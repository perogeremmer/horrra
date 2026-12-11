import type { AppConfig } from "../Support/config";
import { DatabaseSessionStore } from "./drivers/DatabaseSessionStore";
import { MemorySessionStore } from "./drivers/MemorySessionStore";
import type { SessionStore } from "./types";

/**
 * Driver session yang portabel (tidak butuh filesystem atau binding khusus).
 *
 * Driver `file` dan `cache` sengaja dibuat di entry point masing-masing
 * (src/server.ts dan src/worker.ts) karena butuh `node:fs`, binding KV, atau
 * koneksi Redis.
 */
export function createPortableSessionStore(config: AppConfig): SessionStore {
  if (config.sessionDriver === "memory") return new MemorySessionStore();
  return new DatabaseSessionStore();
}
