import type { Context, Hono } from "hono";
import type { Session } from "../Session/Session";
import type { JwtPayload } from "../Support/jwt";

/** User yang sudah terautentikasi (diambil dari klaim JWT). */
export interface AuthUser {
  id: number | string;
  email?: string;
  name?: string;
  role?: string;
  [key: string]: unknown;
}

/** Variabel yang bisa diakses lewat `c.get(...)`. */
export interface AppContextVariables {
  requestId: string;
  /** Selalu di-set oleh middleware session global. */
  session: Session;
  user?: AuthUser;
  jwt?: JwtPayload;
}

export type AppEnv = { Variables: AppContextVariables };
export type AppHono = Hono<AppEnv>;
export type AppContext = Context<AppEnv>;
