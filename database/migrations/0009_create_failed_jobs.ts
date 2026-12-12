import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0009_create_failed_jobs",
  up: (schema) => {
    schema.create("failed_jobs", (table) => {
      table.id();
      table.string("uuid", 64).unique();
      table.string("job", 120);
      table.text("payload").default("{}");
      table.text("error");
      table.integer("attempts").default(1);
      table.datetime("failed_at");
      table.index("failed_at");
    });
  },
  down: (schema) => {
    schema.drop("failed_jobs");
  },
};
