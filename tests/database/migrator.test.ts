import { describe, expect, test } from "bun:test";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { Migrator, type Migration } from "@horrra/core/Database/Migrator";
import { Database } from "@horrra/core/Database/Database";
import { migrations } from "../../database/migrations";
import { loadConfig } from "@horrra/core/Support/config";

const custom: Migration[] = [
  {
    name: "0001_create_a",
    up: (schema) => {
      schema.create("a", (table) => table.id());
    },
    down: (schema) => {
      schema.drop("a");
    },
  },
  {
    name: "0002_create_b",
    up: "CREATE TABLE b (id INTEGER PRIMARY KEY);",
    down: "DROP TABLE IF EXISTS b;",
  },
];

describe("Migrator", () => {
  test("migrate records migrations in one batch and is idempotent", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    expect((await migrator.pending(migrations)).length).toBe(migrations.length);

    const first = await migrator.migrate(migrations);
    expect(first).toEqual(migrations.map((migration) => migration.name));
    expect(await migrator.lastBatch()).toBe(1);

    const second = await migrator.migrate(migrations);
    expect(second).toEqual([]);
    expect(await migrator.applied()).toHaveLength(migrations.length);

    db.close();
  });

  test("status groups applied migrations per batch", async () => {
    const db = new BunSqliteDriver(":memory:");
    const migrator = new Migrator(db);

    await migrator.migrate([custom[0]!]);

    const status = await migrator.status(custom);
    expect(status.applied).toEqual(["0001_create_a"]);
    expect(status.pending).toEqual(["0002_create_b"]);
    expect(status.batch).toBe(1);
    expect(status.batches).toEqual([{ batch: 1, migrations: ["0001_create_a"] }]);

    db.close();
  });

  test("the default rollback reverts the whole last batch", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    await migrator.migrate(migrations);
    const rolled = await migrator.rollback(migrations);

    expect(rolled).toEqual([...migrations].map((migration) => migration.name).reverse());
    expect(await migrator.applied()).toHaveLength(0);

    // Every table has been dropped by `down`.
    await expect(Database.raw("SELECT * FROM activity_logs")).rejects.toThrow();
    await expect(Database.raw("SELECT * FROM users")).rejects.toThrow();
    db.close();
  });

  test("rollback with step reverts only the last N migrations", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    await migrator.migrate(migrations);
    const rolled = await migrator.rollback(migrations, { step: 1 });

    expect(rolled).toEqual([migrations.at(-1)!.name]);
    expect(await migrator.applied()).toHaveLength(migrations.length - 1);
    expect(await migrator.lastBatch()).toBe(1);
    db.close();
  });

  test("the second batch is rolled back without touching the first", async () => {
    const db = new BunSqliteDriver(":memory:");
    const migrator = new Migrator(db);

    await migrator.migrate([custom[0]!]); // batch 1
    await migrator.migrate(custom); // batch 2 (0002 only)
    expect(await migrator.lastBatch()).toBe(2);

    const rolled = await migrator.rollback(custom);
    expect(rolled).toEqual(["0002_create_b"]);
    expect(await migrator.applied()).toEqual(["0001_create_a"]);

    db.close();
  });

  test("reset rolls everything back, refresh resets + migrates", async () => {
    const db = new BunSqliteDriver(":memory:");
    const migrator = new Migrator(db);

    await migrator.migrate(migrations);
    expect(await migrator.reset(migrations)).toHaveLength(migrations.length);
    expect(await migrator.applied()).toHaveLength(0);

    const refreshed = await migrator.refresh(migrations);
    expect(refreshed).toHaveLength(migrations.length);
    expect(await migrator.applied()).toHaveLength(migrations.length);

    // `fresh` is an alias of `refresh`.
    expect(await migrator.fresh(migrations)).toHaveLength(migrations.length);
    db.close();
  });

  test("a migration missing from the registry -> clear error", async () => {
    const db = new BunSqliteDriver(":memory:");
    const migrator = new Migrator(db);

    await migrator.migrate([custom[0]!]);
    await expect(migrator.rollback([])).rejects.toThrow(/missing from the registry/);

    db.close();
  });

  test("upgrades an old migrations table without the batch column", async () => {
    const db = new BunSqliteDriver(":memory:");
    await db.exec(`CREATE TABLE migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );`);
    await db.run("INSERT INTO migrations (name, applied_at) VALUES (?, ?)", [
      "0001_create_a",
      new Date().toISOString(),
    ]);

    const migrator = new Migrator(db);
    expect(await migrator.applied()).toEqual(["0001_create_a"]);
    expect(await migrator.lastBatch()).toBe(1);

    // The next batch starts at 2.
    await migrator.migrate(custom);
    expect(await migrator.lastBatch()).toBe(2);

    const columns = await db.query<{ name: string }>("PRAGMA table_info(migrations)");
    expect(columns.some((column) => column.name === "batch")).toBe(true);
    db.close();
  });
});

describe("driver & config", () => {
  test("BunSqliteDriver query/run/exec", async () => {
    const db = new BunSqliteDriver(":memory:");
    await db.exec("CREATE TABLE demo (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, active INTEGER)");

    const inserted = await db.run("INSERT INTO demo (name, active) VALUES (?, ?)", [
      "example",
      true,
    ]);
    expect(inserted.lastInsertId).toBe(1);
    expect(inserted.changes).toBe(1);

    const rows = await db.query<{ name: string; active: number }>("SELECT * FROM demo");
    expect(rows).toEqual([{ id: 1, name: "example", active: 1 }] as never);

    const updated = await db.run("UPDATE demo SET name = ? WHERE id = ?", ["updated", 1]);
    expect(updated.changes).toBe(1);
    db.close();
  });

  test("normalize param: boolean, Date, object", async () => {
    const db = new BunSqliteDriver(":memory:");
    await db.exec("CREATE TABLE params (id INTEGER PRIMARY KEY, b INTEGER, d TEXT, j TEXT)");
    await db.run("INSERT INTO params (id, b, d, j) VALUES (?, ?, ?, ?)", [
      1,
      false,
      new Date("2024-01-02T03:04:05.000Z"),
      { hello: "world" },
    ]);

    const row = (await db.query<{ b: number; d: string; j: string }>("SELECT * FROM params"))[0];
    expect(row?.b).toBe(0);
    expect(row?.d).toBe("2024-01-02T03:04:05.000Z");
    expect(JSON.parse(row?.j ?? "{}")).toEqual({ hello: "world" });
    db.close();
  });

  test("loadConfig prioritizes the env it is given", () => {
    const config = loadConfig({
      APP_ENV: "test",
      APP_DEBUG: "1",
      APP_API_TOKEN: "abc",
      APP_AUTO_MIGRATE: "0",
    });

    expect(config.env).toBe("test");
    expect(config.debug).toBe(true);
    expect(config.apiToken).toBe("abc");
    expect(config.autoMigrate).toBe(false);
  });
});
