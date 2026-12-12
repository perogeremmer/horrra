import { z } from "zod";
import { Controller } from "./Controller";
import { formRequest, ValidationError } from "@horrra/core/Http/FormRequest";
import { HttpError } from "@horrra/core/Support/HttpError";
import { needsRehash, hashPassword, verifyPassword } from "@horrra/core/Support/hash";
import { User } from "../../Models/User";
import { csrfToken } from "@horrra/core/Http/Csrf";
import { rememberTokens } from "@horrra/core/Auth/RememberTokens";
import { writeCookie } from "@horrra/core/Http/cookies";
import { clientIp } from "@horrra/core/Http/Middleware/rateLimit";
import { route } from "@horrra/core/Http/Router";
import { redirectTo, safeRedirectPath } from "@horrra/core/Http/redirect";
import { forgetCookie } from "@horrra/core/Http/cookies";
import type { AppContext } from "@horrra/core/Http/context";

const loginSchema = z.object({
  email: z.string().trim().email("Invalid email").max(255),
  password: z.string().min(1, "Password is required").max(200),
});

const loginRequest = formRequest(loginSchema, "Invalid login data");

/**
 * Browser auth: the session cookie is the credential, no token needed.
 *
 * The API keeps `/api/auth/login` (JWT + refresh token); these routes are the
 * `php artisan`-era web guard equivalent.
 */
export class WebAuthController extends Controller {
  /** GET /login */
  showLogin = async (c: AppContext) => {
    if (c.get("session")?.get("user_id")) {
      return redirectTo(c, route("dashboard"), 302);
    }

    const session = c.get("session");

    return c.html(
      this.render("auth/login.eta", {
        title: "Sign in",
        csrfToken: csrfToken(c),
        next: c.req.query("next") ?? "",
        email: session?.pull<string>("old_email") ?? "",
        errors: session?.pull<Record<string, string[]>>("errors") ?? {},
      }),
    );
  };

  /** POST /login */
  login = async (c: AppContext) => {
    let data: z.infer<typeof loginSchema>;

    try {
      data = await loginRequest.validate(c);
    } catch (error) {
      if (error instanceof ValidationError) return this.#backWithErrors(c, error.fields);
      throw error;
    }

    const user = await User.findByEmail(data.email);
    const valid = user ? await verifyPassword(data.password, user.password_hash) : false;

    if (!user || !valid) {
      return this.#backWithErrors(c, { email: ["Incorrect email or password"] }, data);
    }

    if (needsRehash(user.password_hash)) {
      await User.update(user.id, { password_hash: await hashPassword(data.password) });
    }

    const session = c.get("session");
    session.regenerate();
    session.set("user_id", user.id);

    // Optional remember me cookie, independent from the session lifetime.
    const body = (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
    const remember = body.remember;
    if (remember === "1" || remember === "on" || remember === "true") {
      const token = await rememberTokens.issue(
        user.id,
        { userAgent: c.req.header("user-agent"), ip: clientIp(c) },
        this.container.config.rememberTtlSeconds,
      );
      writeCookie(c, this.container.config, this.container.config.rememberCookie, token.cookieValue, {
        maxAge: token.ttlSeconds,
      });
    }

    const next = safeRedirectPath(c.req.query("next") ?? null, route("dashboard"));
    return redirectTo(c, next, 303);
  };

  /** POST /logout */
  logout = async (c: AppContext) => {
    const { config } = this.container;
    const cookie = c.req
      .header("cookie")
      ?.match(new RegExp(`(?:^|;\\s*)${config.rememberCookie}=([^;]+)`))?.[1];

    if (cookie) await rememberTokens.revoke(decodeURIComponent(cookie));

    forgetCookie(c, config, config.rememberCookie);
    c.get("session")?.invalidate();
    return redirectTo(c, route("home"), 303);
  };

  /** GET /dashboard (protected by authenticateWeb) */
  dashboard = (c: AppContext) => {
    const user = c.get("user");
    if (!user) throw HttpError.unauthorized("Not logged in");

    return c.html(
      this.render("auth/dashboard.eta", {
        title: "Dashboard",
        user,
        csrfToken: csrfToken(c),
        sessionId: c.get("session").getId(),
      }),
    );
  };

  #backWithErrors(
    c: AppContext,
    fields: Record<string, string[]>,
    data?: { email?: string },
  ) {
    const session = c.get("session");
    session.flash("errors", fields);
    if (data?.email) session.flash("old_email", data.email);

    const next = c.req.query("next");
    const target = next ? `${route("login.show")}?next=${encodeURIComponent(next)}` : route("login.show");

    return redirectTo(c, target, 303);
  }
}
