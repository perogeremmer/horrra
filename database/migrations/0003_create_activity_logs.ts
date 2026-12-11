import type { Migration } from "../../app/Database/Migrator";

export const migration: Migration = {
  name: "0003_create_activity_logs",
  up: [
    `CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      payload TEXT,
      created_at TEXT NOT NULL
    );`,
    `CREATE INDEX IF NOT EXISTS idx_activity_logs_event ON activity_logs (event);`,
  ],
  down: [`DROP TABLE IF EXISTS activity_logs;`],
};
