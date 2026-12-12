import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0003_create_activity_logs",
  up: (schema) => {
    schema.create("activity_logs", (table) => {
      table.id();
      table.string("event");
      table.text("payload").nullable();
      table.timestamp("created_at");
      table.index("event");
    });
  },
  down: (schema) => {
    schema.drop("activity_logs");
  },
};
