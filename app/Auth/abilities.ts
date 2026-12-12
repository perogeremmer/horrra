import type { AuthUser } from "@horrra/core/Http/context";
import { Gate } from "@horrra/core/Auth/Gate";

/** Global instance, used by controllers via `this.authorize(...)`. */
export const gate = new Gate();

function isOwner(user: AuthUser, subject: unknown): boolean {
  if (!subject || typeof subject !== "object") return false;

  const row = subject as { user_id?: unknown };
  if (row.user_id === undefined || row.user_id === null) return false;

  return Number(row.user_id) === Number(user.id);
}

// Built-in abilities. Applications can add more via `gate.define(...)`.
gate.define("admin", (user) => user.role === "admin");

gate.define("upload.view", (user, subject) => isOwner(user, subject) || user.role === "admin");
gate.define("upload.delete", (user, subject) => isOwner(user, subject) || user.role === "admin");
