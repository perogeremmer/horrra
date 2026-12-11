import { describe, expect, test } from "bun:test";
import { BunSqliteDriver } from "../../app/Database/drivers/BunSqliteDriver";
import { Migrator, type Migration } from "../../app/Database/Migrator";
import { Database } from "../../app/Database/Database";
import { migrations } from "../../database/migrations";
import { loadConfig } from "../../app/Support/config";

describe("Migrator", () => {
  test("migrate mencatat migration dan idempotent", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    expect((await migrator.pending(migrations)).length).toBe(migrations.length);

    const first = await migrator.migrate(migrations);
    expect(first).toEqual(migrations.map((migration) => migration.name));

    const second = await migrator.migrate(migrations);
    expect(second).toEqual([]);

    expect(await migrator.applied()).toHaveLength(migrations.length);
    db.close();
  });

  test("status membedakan applied & pending", async () => {
    const db = new BunSqliteDriver(":memory:");
    const migrator = new Migrator(db);
    const custom: Migration[] = [
      { name: "0001_a", up: "CREATE TABLE a (id INTEGER PRIMARY KEY)" },
      { name: "0002_b", up: ["CREATE TABLE b (id INTEGER PRIMARY KEY)"] },
    ];

    await migrator.migrate([custom[0]!]);

    const status = await migrator.status(custom);
    expect(status.applied).toEqual(["0001_a"]);
    expect(status.pending).toEqual(["0002_b"]);
    db.close();
  });

  test("rollback menjalankan down dan menghapus catatan", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    await migrator.migrate(migrations);
    const rolled = await migrator.rollback(migrations, 1);

    expect(rolled).toEqual(["0003_create_activity_logs"]);
    expect(await migrator.applied()).not.toContain("0003_create_activity_logs");

    // Tabel activity_logs sudah di-drop oleh down migration.
    await expect(Database.raw("SELECT * FROM activity_logs")).rejects.toThrow();
    db.close();
  });

  test("fresh = rollback semua + migrate ulang", async () => {
    const db = new BunSqliteDriver(":memory:");
    Database.use(db);
    const migrator = new Migrator(db);

    await migrator.migrate(migrations);
    const rerun = await migrator.fresh(migrations);

    expect(rerun).toHaveLength(migrations.length);
    expect(await migrator.applied()).toHaveLength(migrations.length);
    db.close();
  });
});

describe("driver & config", () => {
  test("BunSqliteDriver query/run/exec", async () => {
    const db = new BunSqliteDriver(":memory:");
    await db.exec("CREATE TABLE demo (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, active INTEGER)");

    const inserted = await db.run("INSERT INTO demo (name, active) VALUES (?, ?)", [
      "contoh",
      true,
    ]);
    expect(inserted.lastInsertId).toBe(1);
    expect(inserted.changes).toBe(1);

    const rows = await db.query<{ name: string; active: number }>("SELECT * FROM demo");
    expect(rows).toEqual([{ id: 1, name: "contoh", active: 1 }] as never);

    const updated = await db.run("UPDATE demo SET name = ? WHERE id = ?", ["baru", 1]);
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

  test("loadConfig memprioritaskan env yang diberikan", () => {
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
