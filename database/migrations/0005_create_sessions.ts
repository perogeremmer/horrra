import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0005_create_sessions",
  up: (schema) => {
    schema.create("sessions", (table) => {
      table.string("id", 128).primary();
      table.text("payload");
      table.datetime("expires_at");
      table.datetime("last_activity").nullable();
      table.index("expires_at");
    });
  },
  down: (schema) => {
    schema.drop("sessions");
  },
};
