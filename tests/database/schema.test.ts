import { describe, expect, test } from "bun:test";
import { SchemaBuilder } from "@horrra/core/Database/Schema";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Database } from "@horrra/core/Database/Database";
import { Migrator, type Migration } from "@horrra/core/Database/Migrator";
import { User, type UserRow } from "../../app/Models/User";
import { migrations } from "../../database/migrations";

describe("Schema builder", () => {
  test("create produces columns, defaults, a unique index, and a foreign key", () => {
    const schema = new SchemaBuilder();

    schema.create("posts", (table) => {
      table.id();
      table.foreignId("user_id").references("users").onDelete("cascade");
      table.string("title", 120);
      table.text("body").default("");
      table.boolean("published").default(false);
      table.timestamps();
      table.unique(["user_id", "title"]);
    });

    const [create, ...indexes] = schema.statements;
    const sql = create ?? "";

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "posts"');
    expect(sql).toContain('"id" INTEGER PRIMARY KEY AUTOINCREMENT');
    expect(sql).toContain('"title" VARCHAR(120) NOT NULL');
    expect(sql).toContain(`"body" TEXT NOT NULL DEFAULT ''`);
    expect(sql).toContain('"published" INTEGER NOT NULL DEFAULT 0');
    expect(sql).toContain('"created_at" TEXT'); // timestamps nullable
    expect(sql).toContain(
      'FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE',
    );
    expect(indexes.join("\n")).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "posts_user_id_title_unique"',
    );
  });

  test("modifiers: nullable, unique, index, and default", () => {
    const schema = new SchemaBuilder();
    schema.create("demo", (table) => {
      table.string("email").unique();
      table.integer("age").nullable().default(0);
      table.string("nickname", 50).index();
    });

    const [create, ...indexes] = schema.statements;
    expect(create).toContain('"email" VARCHAR(255) NOT NULL');
    expect(create).toContain('"age" INTEGER DEFAULT 0'); // nullable -> no NOT NULL
    expect(create).not.toContain('"age" INTEGER NOT NULL');
    expect(indexes.join("\n")).toContain("demo_email_unique");
    expect(indexes.join("\n")).toContain("demo_nickname_index");
  });

  test("dangerous identifiers are rejected", () => {
    const schema = new SchemaBuilder();
    expect(() => schema.create('users; DROP TABLE users; --', (table) => table.id())).toThrow(
      /Invalid SQL identifier/,
    );
    expect(() => schema.create("users", (table) => table.string('bad"name'))).toThrow(
      /Invalid SQL identifier/,
    );
    expect(() => schema.create("users", (table) => table.string("ok").default("x'y"))).not.toThrow();
  });

  test("alter adds a column + index through ALTER TABLE", () => {
    const schema = new SchemaBuilder();
    schema.table("users", (table) => {
      table.string("bio").nullable();
      table.integer("age");
      table.index("age");
    });

    const sql = schema.statements.join("\n");
    expect(sql).toContain('ALTER TABLE "users" ADD COLUMN "bio" VARCHAR(255)');
    expect(sql).toContain('ALTER TABLE "users" ADD COLUMN "age" INTEGER NOT NULL');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS "users_age_index"');
  });

  test("drop + rename + raw", () => {
    const schema = new SchemaBuilder();
    schema.drop("old_table").rename("a", "b").raw("SELECT 1");

    expect(schema.statements).toEqual([
      'DROP TABLE IF EXISTS "old_table";',
      'ALTER TABLE "a" RENAME TO "b";',
      "SELECT 1;",
    ]);
  });

  test("alter with a foreign key / primary key is rejected", () => {
    const withFk = new SchemaBuilder();
    expect(() =>
      withFk.table("posts", (table) => {
        table.foreignId("user_id").references("users");
      }),
    ).toThrow(/cannot add foreign key/i);

    const withPk = new SchemaBuilder();
    expect(() => withPk.table("posts", (table) => table.primary("id"))).toThrow(
      /primary key/i,
    );
  });

  test("a migration using the Schema builder creates a real schema", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);

    await new Migrator(db).migrate(migrations);

    const user = await User.create({
      name: "Budi",
      email: "budi@example.com",
    });
    expect(user.id).toBe(1);
    expect(user.role).toBe("user"); // default from the migration

    const columns = await Database.raw<{ name: string }>("PRAGMA table_info(users)");
    const names = columns.map((column) => column.name);
    expect(names).toEqual(
      expect.arrayContaining(["id", "name", "email", "password_hash", "role", "created_at"]),
    );

    // The foreign key from posts -> users is active (PRAGMA foreign_keys = ON).
    await expect(
      Database.execute("INSERT INTO posts (user_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [
        9999,
        "orphan",
        "",
        "now",
        "now",
      ]),
    ).rejects.toThrow();

    db.close();
  });
});
