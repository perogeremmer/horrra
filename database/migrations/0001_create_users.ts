import type { Migration } from "../../app/Database/Migrator";

export const migration: Migration = {
  name: "0001_create_users",
  up: [
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);`,
  ],
  down: [`DROP TABLE IF EXISTS users;`],
};
