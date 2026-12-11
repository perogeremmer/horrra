import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest } from "../FormRequest";
import { HttpError } from "../../Support/HttpError";
import { hashPassword, needsRehash, verifyPassword } from "../../Support/hash";
import { signJwt } from "../../Support/jwt";
import { User, publicUser, type UserRow } from "../../Models/User";
import type { Session } from "../../Session/Session";
import type { AppContext, AuthUser } from "../context";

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

export interface IssuedToken {
  token: string;
  token_type: "Bearer";
  expires_in: number;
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

    const user = await User.create<UserRow>({
      name,
      email,
      role: "user",
      password_hash: await hashPassword(password),
    });

    this.attachSession(c.get("session"), user);

    return c.json({ data: { user: publicUser(user), ...(await this.issueToken(user)) } }, 201);
  };

  /** POST /api/auth/login */
  login = async (c: AppContext) => {
    const { email, password } = await loginRequest.validate(c);

    const user = await User.findByEmail(email);
    const valid = user ? await verifyPassword(password, user.password_hash) : false;

    // Same message for both cases so it does not leak which email is registered.
    if (!user || !valid) throw HttpError.unauthorized("Incorrect email or password");

    if (needsRehash(user.password_hash)) {
      await User.update<UserRow>(user.id, { password_hash: await hashPassword(password) });
    }

    // New session id after login (prevents session fixation).
    this.attachSession(c.get("session"), user);

    return c.json({ data: { user: publicUser(user), ...(await this.issueToken(user)) } });
  };

  /** GET /api/auth/me */
  me = async (c: AppContext) => {
    const auth = c.get("user");
    if (!auth) throw HttpError.unauthorized("Not logged in");

    const user = await User.find<UserRow>(auth.id);
    if (!user) throw HttpError.notFound("The user of this token no longer exists");

    return c.json({
      data: { user: publicUser(user), claims: c.get("jwt") ?? null },
    });
  };

  /** POST /api/auth/logout */
  logout = async (c: AppContext) => {
    const auth: AuthUser | undefined = c.get("user");

    // Drop the session data and the old id; the middleware sends the empty cookie.
    c.get("session")?.invalidate();

    return c.json({ data: { logged_out: true, user_id: auth?.id ?? null } });
  };

  /** Store the user in the session (login/registration). */
  private attachSession(session: Session | undefined, user: UserRow): void {
    if (!session) return;
    session.regenerate();
    session.set("user_id", user.id);
  }

  /** Issue a JWT for the user (used by register/login). */
  private async issueToken(user: UserRow): Promise<IssuedToken> {
    const { config } = this.container;
    const token = await signJwt(
      { sub: String(user.id), email: user.email, name: user.name, role: user.role },
      {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        expiresInSeconds: config.jwtTtlSeconds,
      },
    );

    return { token, token_type: "Bearer", expires_in: config.jwtTtlSeconds };
  }
}
