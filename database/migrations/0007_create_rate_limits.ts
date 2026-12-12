import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0007_create_rate_limits",
  up: (schema) => {
    schema.create("rate_limits", (table) => {
      table.string("key", 200).primary();
      table.integer("hits").default(0);
      table.datetime("expires_at");
      table.index("expires_at");
    });
  },
  down: (schema) => {
    schema.drop("rate_limits");
  },
};
