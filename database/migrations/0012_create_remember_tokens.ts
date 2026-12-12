import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0012_create_remember_tokens",
  up: (schema) => {
    schema.create("remember_tokens", (table) => {
      table.id();
      table.foreignId("user_id").references("users").onDelete("cascade");
      // The selector is public and only used for lookup; the validator is
      // hashed, so a database leak cannot be replayed as a cookie.
      table.string("selector", 32).unique();
      table.string("validator_hash", 64);
      table.datetime("expires_at");
      table.datetime("created_at").nullable();
      table.string("user_agent", 255).nullable();
      table.string("ip", 64).nullable();
      table.index("user_id");
      table.index("expires_at");
    });
  },
  down: (schema) => {
    schema.drop("remember_tokens");
  },
};
