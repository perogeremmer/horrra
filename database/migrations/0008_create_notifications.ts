import type { Migration } from "../../app/Database/Migrator";

export const migration: Migration = {
  name: "0008_create_notifications",
  up: (schema) => {
    schema.create("notifications", (table) => {
      table.id();
      table.foreignId("notifiable_id").references("users").onDelete("cascade");
      table.string("type", 120);
      table.text("data").default("{}");
      table.datetime("read_at").nullable();
      table.datetime("created_at").nullable();
      table.index("notifiable_id");
    });
  },
  down: (schema) => {
    schema.drop("notifications");
  },
};
