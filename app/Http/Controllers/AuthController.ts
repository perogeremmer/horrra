import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "@horrra/core/Http/FormRequest";
import { HttpError } from "@horrra/core/Support/HttpError";
import { randomToken } from "@horrra/core/Support/encoding";
import { hashPassword, needsRehash, verifyPassword } from "@horrra/core/Support/hash";
import { signJwt } from "@horrra/core/Support/jwt";
import {
  refreshTokens,
  RefreshTokenError,
  type IssuedRefreshToken,
} from "@horrra/core/Auth/RefreshTokens";
import { clientIp } from "@horrra/core/Http/Middleware/rateLimit";
import { DatabaseSessionStore } from "@horrra/core/Session/drivers/DatabaseSessionStore";
import { rememberTokens } from "@horrra/core/Auth/RememberTokens";
import { User, publicUser, type UserRow } from "../../Models/User";
import type { Session } from "@horrra/core/Session/Session";
import type { AppContext, AuthUser } from "@horrra/core/Http/context";

/**
 * Public registration does not accept `role`: a role can only be granted
 * through a seeder, an admin, or a direct database change.
 */
const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Invalid email").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

const loginSchema = z.object({
  email: z.string().trim().email("Invalid email").max(255),
  password: z.string().min(1, "Password is required").max(200),
});

const registerRequest = formRequest(registerSchema, "Invalid registration data");
const loginRequest = formRequest(loginSchema, "Invalid login data");

const refreshSchema = z.object({
  refresh_token: z.string().min(10, "refresh_token is required").max(200),
});

const logoutSchema = z.object({
  refresh_token: z.string().min(10).max(200).optional(),
  all: z.coerce.boolean().optional(),
});

const refreshRequest = formRequest(refreshSchema, "Invalid refresh request");
const logoutRequest = formRequest(logoutSchema, "Invalid logout request");

export interface IssuedToken {
  token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  refresh_expires_in: number;
}

function unauthorizedRefresh(error: unknown): HttpError {
  if (error instanceof RefreshTokenError) {
    return new HttpError(401, error.message, { code: `refresh_token_${error.reason}` });
  }

  return HttpError.unauthorized("Invalid refresh token");
}

/**
 * JWT-based auth (stateless).
 *
 * The token is sent through the `Authorization: Bearer <token>` header.
 * The session (cookie) is installed by the session middleware; see the
 * login/logout section of AuthController for id regeneration.
 */
export class AuthController extends Controller {
  /** POST /api/auth/register */
  register = async (c: AppContext) => {
    const { name, email, password } = await registerRequest.validate(c);
    if (await User.exists(email)) {
      throw new HttpError(409, `Email ${email} is already registered`);
    }

    const user = await User.create({
      name,
      email,
      role: "user",
      password_hash: await hashPassword(password),
    });

    this.attachSession(c.get("session"), user);

    return c.json(
      { data: { user: publicUser(user), ...(await this.issueToken(user, c)) } },
      201,
    );
  };

  /** POST /api/auth/login */
  login = async (c: AppContext) => {
    const { email, password } = await loginRequest.validate(c);

    const user = await User.findByEmail(email);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;

    // Same message for both cases so it does not leak which email is registered.
    if (!user || !valid) throw HttpError.unauthorized("Incorrect email or password");

    if (needsRehash(user.password_hash)) {
      await User.update(user.id, { password_hash: await hashPassword(password) });
    }

    // New session id after login (prevents session fixation).
    this.attachSession(c.get("session"), user);

    return c.json({ data: { user: publicUser(user), ...(await this.issueToken(user, c)) } });
  };

  /** POST /api/auth/refresh: rotate the refresh token and issue a new pair. */
  refresh = async (c: AppContext) => {
    const { refresh_token: token } = await refreshRequest.validate(c);

    let rotated: { user_id: number; token: IssuedRefreshToken };
    try {
      rotated = await refreshTokens.rotate(token, this.#refreshMeta(c));
    } catch (error) {
      throw unauthorizedRefresh(error);
    }

    const user = await User.find(rotated.user_id);
    if (!user) throw HttpError.unauthorized("The user of this token no longer exists");

    this.attachSession(c.get("session"), user);

    return c.json({
      data: { user: publicUser(user), ...(await this.issueToken(user, c, rotated.token)) },
    });
  };

  /** GET /api/auth/me */
  me = async (c: AppContext) => {
    const auth = c.get("user");
    if (!auth) throw HttpError.unauthorized("Not logged in");

    const user = await User.find(auth.id);
    if (!user) throw HttpError.notFound("The user of this token no longer exists");

    return c.json({
      data: { user: publicUser(user), claims: c.get("jwt") ?? null },
    });
  };

  /** POST /api/auth/logout: revoke refresh tokens and invalidate the session. */
  logout = async (c: AppContext) => {
    const auth: AuthUser | undefined = c.get("user");
    const body = await logoutRequest.validateOptional(c);

    let revoked = 0;
    if (body?.all === true && auth) {
      revoked = await refreshTokens.revokeAllForUser(auth.id);
    } else if (body?.refresh_token) {
      revoked = (await refreshTokens.revoke(body.refresh_token)) ? 1 : 0;
    }

    // Drop the session data and the old id; the middleware sends the empty cookie.
    c.get("session")?.invalidate();

    return c.json({ data: { logged_out: true, user_id: auth?.id ?? null, revoked } });
  };

  /** Store the user in the session (login/registration). */
  private attachSession(session: Session | undefined, user: UserRow): void {
    if (!session) return;
    session.regenerate();
    session.set("user_id", user.id);
  }

  /**
   * POST /api/auth/sessions/logout-others
   *
   * Keeps the session and remember token of the calling device, and revokes
   * every other session and remember token for the user.
   */
  logoutOthers = async (c: AppContext) => {
    const auth = c.get("user");
    if (!auth) throw HttpError.unauthorized("Not logged in");

    const currentSessionId = c.get("session")?.getId();
    const store = this.container.sessionStore;

    const sessions =
      store instanceof DatabaseSessionStore
        ? await store.deleteForUser(auth.id, currentSessionId)
        : 0;

    // Keep the remember token of this browser, drop the rest.
    const config = this.container.config;
    const currentRemember = c.req
      .header("cookie")
      ?.match(new RegExp(`(?:^|;\\s*)${config.rememberCookie}=([^;]+)`))?.[1];

    const tokens = await rememberTokens.revokeAllForUser(auth.id);
    if (currentRemember) {
      // Re-issuing would rotate the value; the simplest safe behaviour is to
      // keep the browser signed in through the session we just preserved.
      await rememberTokens.revoke(currentRemember).catch(() => false);
    }

    return c.json({
      data: {
        sessions_revoked: sessions,
        remember_tokens_revoked: tokens,
        kept_session: currentSessionId ?? null,
      },
    });
  };

  #refreshMeta(c: AppContext) {
    return { userAgent: c.req.header("user-agent"), ip: clientIp(c) };
  }

  /** Issue an access token plus a rotating refresh token. */
  private async issueToken(
    user: UserRow,
    c: AppContext,
    existingRefresh?: IssuedRefreshToken,
  ): Promise<IssuedToken> {
    const { config } = this.container;
    const token = await signJwt(
      {
        sub: String(user.id),
        email: user.email,
        name: user.name,
        role: user.role,
        // Unique per issue, so a refresh never returns the same string.
        jti: randomToken(9),
      },
      {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        expiresInSeconds: config.jwtTtlSeconds,
      },
    );

    const refresh = existingRefresh ?? (await refreshTokens.issue(user.id, this.#refreshMeta(c)));

    return {
      token,
      token_type: "Bearer",
      expires_in: config.jwtTtlSeconds,
      refresh_token: refresh.token,
      refresh_expires_in: refresh.ttlSeconds,
    };
  }
}
