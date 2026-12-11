import type { Migration } from "../../app/Database/Migrator";

export const migration: Migration = {
  name: "0002_create_posts",
  up: [
    `CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts (user_id);`,
  ],
  down: [`DROP TABLE IF EXISTS posts;`],
};
