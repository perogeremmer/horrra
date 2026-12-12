import type { AppConfig } from "@horrra/core/Support/config";
import { DatabaseSessionStore } from "./drivers/DatabaseSessionStore";
import { MemorySessionStore } from "./drivers/MemorySessionStore";
import type { SessionStore } from "./types";

/**
 * Portable session drivers (no filesystem or special binding required).
 *
 * The `file` and `cache` drivers are deliberately built in their own entry points
 * (src/server.ts and src/worker.ts) because they need `node:fs`, a KV binding, or
 * a Redis connection.
 */
export function createPortableSessionStore(config: AppConfig): SessionStore {
  if (config.sessionDriver === "memory") return new MemorySessionStore();
  return new DatabaseSessionStore();
}
