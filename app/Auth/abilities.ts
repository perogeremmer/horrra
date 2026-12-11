import type { AuthUser } from "../Http/context";
import { Gate } from "./Gate";

/** Instance global, dipakai controller lewat `this.authorize(...)`. */
export const gate = new Gate();

function isOwner(user: AuthUser, subject: unknown): boolean {
  if (!subject || typeof subject !== "object") return false;

  const row = subject as { user_id?: unknown };
  if (row.user_id === undefined || row.user_id === null) return false;

  return Number(row.user_id) === Number(user.id);
}

// Ability bawaan. Aplikasi boleh menambah lewat `gate.define(...)`.
gate.define("admin", (user) => user.role === "admin");

gate.define("upload.view", (user, subject) => isOwner(user, subject) || user.role === "admin");
gate.define("upload.delete", (user, subject) => isOwner(user, subject) || user.role === "admin");
