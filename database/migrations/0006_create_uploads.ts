import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0006_create_uploads",
  up: (schema) => {
    schema.create("uploads", (table) => {
      table.id();
      table.foreignId("user_id").nullable().references("users").onDelete("cascade");
      table.string("path", 255);
      table.string("original_name", 255);
      table.string("mime", 100);
      table.integer("size");
      table.timestamps();
      table.index("user_id");
    });
  },
  down: (schema) => {
    schema.drop("uploads");
  },
};
