import type { Context, Hono } from "hono";
import type { Session } from "@horrra/core/Session/Session";
import type { JwtPayload } from "@horrra/core/Support/jwt";

/** Authenticated user (taken from the JWT claims). */
export interface AuthUser {
  id: number | string;
  email?: string;
  name?: string;
  role?: string;
  [key: string]: unknown;
}

/** Variables that can be read through `c.get(...)`. */
export interface AppContextVariables {
  requestId: string;
  /** Always set by the global session middleware. */
  session: Session;
  user?: AuthUser;
  jwt?: JwtPayload;
}

export type AppEnv = { Variables: AppContextVariables };
export type AppHono = Hono<AppEnv>;
export type AppContext = Context<AppEnv>;
