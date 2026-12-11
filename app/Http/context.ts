import type { Context, Hono } from "hono";

/** Variabel yang bisa diakses lewat `c.get(...)`. */
export interface AppContextVariables {
  requestId: string;
}

export type AppEnv = { Variables: AppContextVariables };
export type AppHono = Hono<AppEnv>;
export type AppContext = Context<AppEnv>;
