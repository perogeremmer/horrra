import { createMiddleware } from "hono/factory";
import type { AppContext, AppEnv, AuthUser } from "../context";
import type { AppConfig } from "../../Support/config";
import {
  isJwtError,
  verifyJwt,
  type JwtAlgorithm,
  type JwtPayload,
} from "../../Support/jwt";

export interface JwtAuthOptions {
  /** Bila true, request tanpa token tetap dilanjutkan (user tidak di-set). */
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
 * Klaim JWT -> AuthUser.
 * `sub` wajib ada dan menjadi id user; klaim lain diteruskan apa adanya.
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
 * Middleware auth JWT (stateless).
 *
 *   const jwt = authenticateJwt(container.config);
 *   app.get("/api/profile", jwt, handler);
 *
 * Setelah lolos, handler bisa memakai `c.get("user")` dan `c.get("jwt")`.
 */
export const authenticateJwt = (config: AppConfig, options: JwtAuthOptions = {}) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const token = bearerToken(c.req.header("authorization"));

    if (!token) {
      if (options.optional) {
        await next();
        return;
      }
      return unauthorized(c, "Token JWT tidak ditemukan", "token_missing");
    }

    try {
      const { payload } = await verifyJwt(token, {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        algorithms: options.algorithms,
        audience: options.audience,
      });

      const user = toAuthUser(payload);
      if (!user) throw Object.assign(new Error("Klaim sub tidak ada"), { code: "invalid_claim" });

      c.set("jwt", payload);
      c.set("user", user);
    } catch (error) {
      if (options.optional) {
        await next();
        return;
      }

      const code = isJwtError(error) ? error.code : "invalid_token";
      const message = isJwtError(error) ? error.message : "Token JWT tidak valid";
      return unauthorized(c, message, code);
    }

    await next();
  });
