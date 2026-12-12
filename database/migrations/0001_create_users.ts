import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0001_create_users",
  up: (schema) => {
    schema.create("users", (table) => {
      table.id();
      table.string("name");
      table.string("email").unique();
      table.string("password_hash").nullable();
      table.string("role", 32).default("user");
      table.timestamps();
    });
  },
  down: (schema) => {
    schema.drop("users");
  },
};
