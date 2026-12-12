import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0010_create_refresh_tokens",
  up: (schema) => {
    schema.create("refresh_tokens", (table) => {
      table.id();
      table.foreignId("user_id").references("users").onDelete("cascade");
      // Only the sha256 of the token is stored, never the token itself.
      table.string("token_hash", 64).unique();
      table.datetime("expires_at");
      table.datetime("revoked_at").nullable();
      table.datetime("created_at").nullable();
      table.datetime("last_used_at").nullable();
      table.string("user_agent", 255).nullable();
      table.string("ip", 64).nullable();
      table.index("user_id");
      table.index("expires_at");
    });
  },
  down: (schema) => {
    schema.drop("refresh_tokens");
  },
};
