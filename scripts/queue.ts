/**
 * Kelola job gagal (analog `php artisan queue:failed` dan kawan-kawan).
 *
 *   bun run queue:failed                 # daftar job gagal
 *   bun run queue:retry --id=3           # coba satu job lagi
 *   bun run queue:retry --all            # coba semua
 *   bun run queue:forget --id=3          # hapus satu baris
 *   bun run queue:flush                  # hapus semua baris
 */
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { BunSqliteDriver } from "../app/Database/drivers/BunSqliteDriver";
import { Database } from "../app/Database/Database";
import { Migrator } from "../app/Database/Migrator";
import { migrations } from "../database/migrations";
import { failedJobs } from "../app/Queue/FailedJobs";
import { createMailDriver } from "../app/Mail/factory";
import { Mail } from "../app/Mail/Mail";
import { loadConfig } from "../app/Support/config";

const dbFile = process.env.DB_FILE ?? "storage/database.sqlite";
if (dbFile !== ":memory:") await mkdir(dirname(dbFile), { recursive: true });

const db = new BunSqliteDriver(dbFile);
Database.use(db);
await new Migrator(db).migrate(migrations);

// Tugas yang memakai Mail (misalnya welcome email) butuh driver aktif.
const config = loadConfig();
Mail.use(createMailDriver(config));

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const valueOf = (flag: string) => args.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);

function requireId(): number {
  const raw = valueOf("--id");
  const id = Number(raw);

  if (!raw || !Number.isInteger(id) || id <= 0) {
    console.error("--id wajib diisi dengan angka, contoh: --id=3");
    db.close();
    process.exit(1);
  }

  return id;
}

if (has("--flush")) {
  const removed = await failedJobs.flush();
  console.log(`✓ ${removed} failed job dihapus`);
} else if (has("--forget")) {
  const removed = await failedJobs.forget(requireId());
  console.log(removed ? "✓ failed job dihapus" : "· failed job tidak ditemukan");
} else if (has("--retry")) {
  if (has("--all")) {
    const result = await failedJobs.retryAll();
    console.log(`✓ ${result.retried} job berhasil, ${result.stillFailing} masih gagal`);
    if (result.stillFailing > 0) process.exitCode = 1;
  } else {
    const id = requireId();
    const ok = await failedJobs.retry(id);
    console.log(ok ? `✓ job ${id} berhasil dijalankan ulang` : `✗ job ${id} masih gagal`);
    if (!ok) process.exitCode = 1;
  }
} else {
  const rows = await failedJobs.list();

  if (rows.length === 0) {
    console.log("Tidak ada failed job.");
  } else {
    console.log("ID    ATTEMPTS  FAILED AT             JOB");
    console.log("----  --------  --------------------  ------------------------------");

    for (const row of rows) {
      console.log(
        `${String(row.id).padEnd(4)}  ${String(row.attempts).padEnd(8)}  ${row.failed_at.padEnd(20)}  ${row.job}`,
      );
      console.log(`      ${row.error.split("\n")[0]?.slice(0, 100)}`);
    }

    console.log(`\n${rows.length} failed job. Coba lagi: bun run queue:retry --id=<id>`);
  }
}

db.close();
