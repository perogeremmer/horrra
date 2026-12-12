import { createMiddleware } from "hono/factory";
import type { AppContext, AppEnv, AuthUser } from "../context";
import type { AppConfig } from "@horrra/core/Support/config";
import {
  isJwtError,
  verifyJwt,
  type JwtAlgorithm,
  type JwtPayload,
} from "@horrra/core/Support/jwt";

export interface JwtAuthOptions {
  /** When true, requests without a token still continue (no user is set). */
  optional?: boolean;
  algorithms?: JwtAlgorithm[];
  audience?: string | string[];
}

function bearerToken(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

/**
 * JWT claims -> AuthUser.
 * `sub` is required and becomes the user id; other claims are passed through as is.
 */
export function toAuthUser(payload: JwtPayload): AuthUser | undefined {
  const subject = payload.sub;
  if (subject === undefined || subject === "") return undefined;

  const id = /^\d+$/.test(subject) ? Number(subject) : subject;
  const user: AuthUser = { ...payload, id };

  delete user.sub;
  return user;
}

function unauthorized(c: AppContext, message: string, code: string) {
  return c.json({ error: { message, code } }, 401);
}

/**
 * JWT auth middleware (stateless).
 *
 *   const jwt = authenticateJwt(container.config);
 *   app.get("/api/profile", jwt, handler);
 *
 * Once it passes, the handler can use `c.get("user")` and `c.get("jwt")`.
 */
export const authenticateJwt = (config: AppConfig, options: JwtAuthOptions = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const token = bearerToken(c.req.header("authorization"));

    if (!token) {
      if (options.optional) {
        await next();
        return;
      }
      return unauthorized(c, "JWT token not found", "token_missing");
    }

    try {
      const { payload } = await verifyJwt(token, {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        algorithms: options.algorithms,
        audience: options.audience,
      });

      const user = toAuthUser(payload);
      if (!user) throw Object.assign(new Error("Missing sub claim"), { code: "invalid_claim" });

      c.set("jwt", payload);
      c.set("user", user);
    } catch (error) {
      if (options.optional) {
        await next();
        return;
      }

      const code = isJwtError(error) ? error.code : "invalid_token";
      const message = isJwtError(error) ? error.message : "Invalid JWT token";
      return unauthorized(c, message, code);
    }

    await next();
  });
