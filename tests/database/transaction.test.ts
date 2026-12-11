import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { BunSqliteDriver } from "../../app/Database/drivers/BunSqliteDriver";
import { D1Driver, type D1DatabaseLike, type D1PreparedStatementLike, type D1ResultLike } from "../../app/Database/drivers/D1Driver";
import { Database, TransactionError } from "../../app/Database/Database";
import { User } from "../../app/Models/User";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM users");
});

function userRow(email: string) {
  const now = new Date().toISOString();
  return ["Uji", email, "user", now, now];
}

describe("Database.transaction (bun:sqlite)", () => {
  test("commit: semua statement tersimpan", async () => {
    const results = await Database.transaction((tx) => {
      tx.execute(
        "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        userRow("satu@example.com"),
      );
      tx.execute(
        "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        userRow("dua@example.com"),
      );
    });

    expect(results).toHaveLength(2);
    expect(results[0]?.changes).toBe(1);
    expect(results[0]?.lastInsertId).toBeGreaterThan(0);
    expect(await User.count()).toBe(2);
  });

  test("rollback: statement pertama dibatalkan saat statement kedua gagal", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("satu@example.com"),
        );
        // email duplikat: unique constraint gagal
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("satu@example.com"),
        );
      }),
    ).rejects.toThrow();

    expect(await User.count()).toBe(0);
  });

  test("callback tanpa statement tidak menyentuh database", async () => {
    const results = await Database.transaction(() => {});
    expect(results).toEqual([]);
  });

  test("callback yang melempar error tidak mengeksekusi apa pun", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("tiga@example.com"),
        );
        throw new Error("batal");
      }),
    ).rejects.toThrow(/batal/);

    expect(await User.count()).toBe(0);
  });

  test("transaksi tidak bisa bersarang", async () => {
    await expect(
      Database.transaction(async () => {
        await Database.transaction(() => {});
      }),
    ).rejects.toBeInstanceOf(TransactionError);
  });

  test("query dan model ditolak di dalam transaksi", async () => {
    await Database.transaction(async (tx) => {
      expect(() => tx.query()).toThrow(/query tidak tersedia/);
      expect(() => tx.first()).toThrow(/query tidak tersedia/);
      await expect(Database.raw("SELECT 1")).rejects.toThrow(/di dalam transaksi/);
      await expect(Database.execute("SELECT 1")).rejects.toThrow(/di dalam transaksi/);
      await expect(User.count()).rejects.toThrow(/di dalam transaksi/);
    });

    // setelah transaksi selesai, facade kembali normal
    expect(await User.count()).toBe(0);
  });

  test("SQL kosong ditolak", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute("   ");
      }),
    ).rejects.toThrow(/SQL kosong/);
  });

  test("statement DDL ikut dalam batch", async () => {
    await Database.transaction((tx) => {
      tx.execute("CREATE TABLE sementara (id INTEGER PRIMARY KEY, nama TEXT)");
      tx.execute("INSERT INTO sementara (nama) VALUES (?)", ["a"]);
    });

    expect(await Database.first("SELECT nama FROM sementara")).toEqual({ nama: "a" });

    await Database.execute("DROP TABLE sementara");
  });
});

describe("DatabaseDriver.batch", () => {
  test("BunSqliteDriver.batch mengembalikan hasil per statement", async () => {
    const db = new BunSqliteDriver(":memory:");
    const results = await db.batch([
      { sql: "CREATE TABLE u (id INTEGER PRIMARY KEY, nama TEXT)" },
      { sql: "INSERT INTO u (nama) VALUES (?)", params: ["a"] },
      { sql: "INSERT INTO u (nama) VALUES (?)", params: [undefined] },
    ]);

    expect(results).toHaveLength(3);
    expect(results[2]?.changes).toBe(1);

    const rows = await db.query<{ nama: string | null }>("SELECT nama FROM u ORDER BY id");
    expect(rows).toEqual([{ nama: "a" }, { nama: null }]);
    db.close();
  });

  test("BunSqliteDriver.batch tanpa statement tidak membuka transaksi", async () => {
    const db = new BunSqliteDriver(":memory:");
    expect(await db.batch([])).toEqual([]);
    db.close();
  });

  test("D1Driver.batch memakai D1 batch, bukan run per statement", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    let batchCalls = 0;

    const prepare = (sql: string): D1PreparedStatementLike => {
      const statement: D1PreparedStatementLike = {
        bind(...params) {
          calls.push({ sql, params });
          return statement;
        },
        async all<T>() {
          return { results: [] } as D1ResultLike<T>;
        },
        async run() {
          return { meta: { last_row_id: 7, changes: 1 } } as D1ResultLike<never>;
        },
      };
      return statement;
    };

    const fake: D1DatabaseLike = {
      prepare,
      async exec() {
        return {};
      },
      async batch(statements) {
        batchCalls += 1;
        expect(statements).toHaveLength(2);
        return [{ meta: { last_row_id: 1, changes: 1 } }, { meta: { last_row_id: 2, changes: 3 } }];
      },
    };

    const results = await new D1Driver(fake).batch([
      { sql: "INSERT INTO a VALUES (?)", params: ["x"] },
      { sql: "UPDATE b SET c = ?", params: [true] },
    ]);

    expect(batchCalls).toBe(1);
    // parameter dinormalisasi (boolean -> 1) sebelum di-bind
    expect(calls).toEqual([
      { sql: "INSERT INTO a VALUES (?)", params: ["x"] },
      { sql: "UPDATE b SET c = ?", params: [1] },
    ]);
    expect(results).toEqual([
      { lastInsertId: 1, changes: 1 },
      { lastInsertId: 2, changes: 3 },
    ]);
  });

  test("D1Driver.batch meneruskan kegagalan dari D1", async () => {
    const fake: D1DatabaseLike = {
      prepare: () =>
        ({
          bind: () => fake.prepare(""),
          all: async () => ({ results: [] }),
          run: async () => ({}),
        }) as unknown as D1PreparedStatementLike,
      async exec() {
        return {};
      },
      async batch() {
        throw new Error("D1_ERROR: UNIQUE constraint failed");
      },
    };

    await expect(new D1Driver(fake).batch([{ sql: "INSERT INTO a VALUES (1)" }])).rejects.toThrow(
      /UNIQUE/,
    );
  });
});
