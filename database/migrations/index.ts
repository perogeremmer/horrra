import { migration as createActivityLogs } from "./0003_create_activity_logs";
import { migration as createPosts } from "./0002_create_posts";
import { migration as createUsers } from "./0001_create_users";
import type { Migration } from "../../app/Database/Migrator";

/**
 * Registry migration (diurutkan manual / kronologis).
 * Tambah migration baru: buat file `0004_xxx.ts`, lalu daftarkan di sini.
 */
export const migrations: Migration[] = [createUsers, createPosts, createActivityLogs];
