import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0011_create_scheduler_locks",
  up: (schema) => {
    schema.create("scheduler_locks", (table) => {
      table.string("name", 120).primary();
      table.string("owner", 120);
      table.datetime("locked_until");
      table.index("locked_until");
    });
  },
  down: (schema) => {
    schema.drop("scheduler_locks");
  },
};
