import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0002_create_posts",
  up: (schema) => {
    schema.create("posts", (table) => {
      table.id();
      table.foreignId("user_id").references("users").onDelete("cascade");
      table.string("title", 180);
      table.text("body").default("");
      table.boolean("published").default(false);
      table.timestamps();
      table.index("user_id");
    });
  },
  down: (schema) => {
    schema.drop("posts");
  },
};
