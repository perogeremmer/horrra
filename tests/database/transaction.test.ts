import { beforeEach, describe, expect, test } from "bun:test";
import { createTestContext, type TestContext } from "../helpers";
import { BunSqliteDriver } from "@horrra/core/Database/drivers/BunSqliteDriver";
import { D1Driver, type D1DatabaseLike, type D1PreparedStatementLike, type D1ResultLike } from "@horrra/core/Database/drivers/D1Driver";
import { Database, TransactionError } from "@horrra/core/Database/Database";
import { User } from "../../app/Models/User";

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
  await Database.execute("DELETE FROM users");
});

function userRow(email: string) {
  const now = new Date().toISOString();
  return ["Test", email, "user", now, now];
}

describe("Database.transaction (bun:sqlite)", () => {
  test("commit: every statement is stored", async () => {
    const results = await Database.transaction((tx) => {
      tx.execute(
        "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        userRow("one@example.com"),
      );
      tx.execute(
        "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        userRow("two@example.com"),
      );
    });

    expect(results).toHaveLength(2);
    expect(results[0]?.changes).toBe(1);
    expect(results[0]?.lastInsertId).toBeGreaterThan(0);
    expect(await User.count()).toBe(2);
  });

  test("rollback: the first statement is reverted when the second one fails", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("one@example.com"),
        );
        // duplicate email: the unique constraint fails
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("one@example.com"),
        );
      }),
    ).rejects.toThrow();

    expect(await User.count()).toBe(0);
  });

  test("a callback without statements does not touch the database", async () => {
    const results = await Database.transaction(() => {});
    expect(results).toEqual([]);
  });

  test("a callback that throws executes nothing", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute(
          "INSERT INTO users (name, email, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          userRow("three@example.com"),
        );
        throw new Error("cancelled");
      }),
    ).rejects.toThrow(/cancelled/);

    expect(await User.count()).toBe(0);
  });

  test("transactions cannot be nested", async () => {
    await expect(
      Database.transaction(async () => {
        await Database.transaction(() => {});
      }),
    ).rejects.toBeInstanceOf(TransactionError);
  });

  test("query and models are rejected inside a transaction", async () => {
    await Database.transaction(async (tx) => {
      expect(() => tx.query()).toThrow(/query is not available/);
      expect(() => tx.first()).toThrow(/query is not available/);
      await expect(Database.raw("SELECT 1")).rejects.toThrow(/cannot be used inside a transaction/);
      await expect(Database.execute("SELECT 1")).rejects.toThrow(/cannot be used inside a transaction/);
      await expect(User.count()).rejects.toThrow(/cannot be used inside a transaction/);
    });

    // after the transaction finishes the facade is back to normal
    expect(await User.count()).toBe(0);
  });

  test("empty SQL is rejected", async () => {
    await expect(
      Database.transaction((tx) => {
        tx.execute("   ");
      }),
    ).rejects.toThrow(/Empty SQL/);
  });

  test("DDL statements join the batch", async () => {
    await Database.transaction((tx) => {
      tx.execute("CREATE TABLE temporary (id INTEGER PRIMARY KEY, name TEXT)");
      tx.execute("INSERT INTO temporary (name) VALUES (?)", ["a"]);
    });

    expect(await Database.first("SELECT name FROM temporary")).toEqual({ name: "a" });

    await Database.execute("DROP TABLE temporary");
  });
});

describe("DatabaseDriver.batch", () => {
  test("BunSqliteDriver.batch returns one result per statement", async () => {
    const db = new BunSqliteDriver(":memory:");
    const results = await db.batch([
      { sql: "CREATE TABLE u (id INTEGER PRIMARY KEY, name TEXT)" },
      { sql: "INSERT INTO u (name) VALUES (?)", params: ["a"] },
      { sql: "INSERT INTO u (name) VALUES (?)", params: [undefined] },
    ]);

    expect(results).toHaveLength(3);
    expect(results[2]?.changes).toBe(1);

    const rows = await db.query<{ name: string | null }>("SELECT name FROM u ORDER BY id");
    expect(rows).toEqual([{ name: "a" }, { name: null }]);
    db.close();
  });

  test("BunSqliteDriver.batch without statements does not open a transaction", async () => {
    const db = new BunSqliteDriver(":memory:");
    expect(await db.batch([])).toEqual([]);
    db.close();
  });

  test("D1Driver.batch uses a D1 batch instead of running each statement", async () => {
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
    // parameters are normalized (boolean -> 1) before being bound
    expect(calls).toEqual([
      { sql: "INSERT INTO a VALUES (?)", params: ["x"] },
      { sql: "UPDATE b SET c = ?", params: [1] },
    ]);
    expect(results).toEqual([
      { lastInsertId: 1, changes: 1 },
      { lastInsertId: 2, changes: 3 },
    ]);
  });

  test("D1Driver.batch forwards failures from D1", async () => {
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
