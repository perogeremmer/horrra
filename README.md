# Horrra

**Hono starter berkonsep Laravel untuk Bun dan Cloudflare Workers.**
Routing, middleware, controller, model, migration, queue, dan template Blade-like —
satu basis kode, jalan di dua runtime.

[![CI](https://github.com/perogeremmer/horrra/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/perogeremmer/horrra/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Bun](https://img.shields.io/badge/Bun-%E2%89%A51.1-black?logo=bun&logoColor=white)](https://bun.sh)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#kontribusi)

> **Status: 0.x (eksperimental).** API dan struktur masih bisa berubah sebelum 1.0.
> Horrra saat ini adalah *starter kernel* di atas [Hono](https://hono.dev) — bukan framework
> terpisah dari nol. Lihat [Roadmap](#roadmap).

---

## Daftar isi

- [Kenapa Horrra](#kenapa-horrra)
- [Kebutuhan](#kebutuhan)
- [Instalasi](#instalasi)
- [Menjalankan](#menjalankan)
- [Perintah](#perintah)
- [Struktur direktori](#struktur-direktori)
- [Peta Laravel → Horrra](#peta-laravel--horrra)
- [Routing](#routing)
- [Middleware](#middleware)
- [Controller](#controller)
- [Model](#model)
- [Database & migration](#database--migration)
- [View (Blade-like)](#view-blade-like)
- [Queue & job](#queue--job)
- [Testing](#testing)
- [Deploy ke Cloudflare](#deploy-ke-cloudflare)
- [Konfigurasi](#konfigurasi)
- [Roadmap](#roadmap)
- [Kontribusi](#kontribusi)
- [Lisensi](#lisensi)

---

## Kenapa Horrra

- **Familiar.** Folder `app/`, `routes/`, `database/migrations/`, `resources/views/`
  dan alur *route → middleware → controller → model → view* seperti Laravel.
- **Satu kode, dua runtime.** Develop pakai `bun:sqlite` + queue in-memory, deploy ke
  Cloudflare Workers dengan **D1** + **Cloudflare Queues** tanpa mengubah controller/model.
- **Tanpa ORM berat.** Model ActiveRecord ringan; butuh query rumit? Pakai raw SQL.
- **Template tanpa build tool aneh.** Eta (mirip Blade) dengan layout & partials,
  di-precompile agar aman di Workers.
- **Dependency minimal.** Hono, Eta, Zod. Sisanya Web Platform API.

```
Bun (development)                        Cloudflare Workers (production)
─────────────────                        ──────────────────────────────
src/server.ts                            src/worker.ts
Bun.serve(app.fetch)                     fetch handler + queue consumer
BunSqliteDriver  (storage/*.sqlite)      D1Driver (SQLite serverless)
MemoryQueueDriver                        CloudflareQueueDriver
        └──────────────┬─────────────────────────┘
                       ▼
                app/Kernel.ts
        middleware → routes → controller → model → database
        views: resources/views/**/*.eta (precompiled)
```

## Kebutuhan

| Tool | Versi | Catatan |
| --- | --- | --- |
| [Bun](https://bun.sh) | ≥ 1.1 | runtime dev, test, dan CLI |
| Akun Cloudflare | — | hanya untuk deploy (opsional saat development) |

`wrangler` sudah ada di `devDependencies`, tidak perlu install global.

## Instalasi

```bash
# 1. clone starter
git clone https://github.com/perogeremmer/horrra.git my-app
cd my-app

# 2. install dependency
bun install

# 3. siapkan environment (opsional — default sudah jalan)
cp .env.example .env

# 4. jalankan
bun run dev
```

Buka <http://localhost:3000>.

Saat pertama kali dijalankan, Horrra otomatis membuat file SQLite di
`storage/database.sqlite` dan menjalankan semua migration (`APP_AUTO_MIGRATE=1`).

## Menjalankan

```bash
bun run dev      # dev server + watch, http://localhost:3000
bun run start    # tanpa watch
bun run seed     # isi data contoh (3 user, 3 post)
```

Endpoint yang bisa langsung dicoba:

| Method | Path | Auth | Keterangan |
| --- | --- | --- | --- |
| `GET` | `/` | – | Home page (Eta) + statistik DB |
| `GET` | `/users` | – | Tabel user server-rendered |
| `GET` | `/api/health` | – | Status app, driver DB, jumlah migration |
| `GET` | `/api/users` | Bearer | List user + pagination |
| `POST` | `/api/users` | Bearer | Buat user (validasi Zod) + dispatch job |
| `GET` | `/api/users/:id` | Bearer | Detail user |
| `DELETE` | `/api/users/:id` | Bearer | Hapus user |
| `GET` | `/api/users/:id/posts` | Bearer | Post milik user |
| `GET` | `/api/posts` | Bearer | List post |
| `POST` | `/api/posts` | Bearer | Buat post |
| `GET` | `/api/raw/users` | Bearer | Contoh raw query JOIN + agregasi |
| `GET` | `/api/jobs` | Bearer | Job terdaftar + activity log |
| `POST` | `/api/jobs/welcome-email` | Bearer | Dispatch job ke queue |

Token default development: `dev-secret-token` (`APP_API_TOKEN`).

```bash
curl http://localhost:3000/api/health

curl -H "Authorization: Bearer dev-secret-token" http://localhost:3000/api/users

curl -X POST http://localhost:3000/api/users \
  -H "content-type: application/json" \
  -H "Authorization: Bearer dev-secret-token" \
  -d '{"name":"Budi","email":"budi@example.com","password":"rahasia123"}'
```

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `bun run dev` | Dev server + watch |
| `bun run start` | Server tanpa watch |
| `bun run build:views` | Precompile `resources/views/**/*.eta` |
| `bun run migrate` | Jalankan migration yang pending |
| `bun run migrate:status` | Lihat migration applied/pending |
| `bun run migrate:rollback` | Rollback 1 migration terakhir |
| `bun run db:fresh` | Rollback semua + migrate ulang |
| `bun run seed` | Isi data contoh |
| `bun test` | Semua test |
| `bun run test:watch` | Test mode watch |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run deploy` | `build:views` + `wrangler deploy` |
| `bun run preview` | Simulasi Workers + D1 + Queues lokal |

## Struktur direktori

```
app/
  Container.ts                  # container dependency (config, db, queue)
  Kernel.ts                     # createApp(): middleware → routes
  Database/
    Database.ts                 # facade: Database.raw / execute / first
    Migrator.ts                 # migrate, status, rollback, fresh
    types.ts                    # kontrak driver database
    drivers/BunSqliteDriver.ts  # bun:sqlite (dev, CLI, test)
    drivers/D1Driver.ts         # Cloudflare D1
  Http/
    context.ts                  # tipe env Hono
    Controllers/                # Home, User, Post, Job, Health + base Controller
    Middleware/                 # auth, logger, requestId, error & 404 handler
  Models/
    BaseModel.ts                # ActiveRecord ringan
    User.ts, Post.ts            # contoh model
  Queue/
    Queue.ts                    # facade: Queue.dispatch()
    Consumer.ts                 # handler batch Cloudflare Queues
    Jobs/index.ts               # registry job
    drivers/                    # MemoryQueueDriver, CloudflareQueueDriver
  Support/                      # config, HttpError, hash
  Views/                        # engine Eta + opsi precompile
database/migrations/            # 0001_create_users, 0002_create_posts, ...
resources/views/                # layout, partials, home, users, errors
routes/web.ts · routes/api.ts
scripts/                        # build-views, migrate, seed
src/server.ts                   # entry Bun
src/worker.ts                   # entry Cloudflare Workers
tests/                          # HTTP e2e, model, migration, queue, view
```

## Peta Laravel → Horrra

| Laravel | Horrra |
| --- | --- |
| `routes/web.php` | `routes/web.ts` |
| `routes/api.php` | `routes/api.ts` |
| `app/Http/Middleware` | `app/Http/Middleware/` |
| `app/Http/Controllers` | `app/Http/Controllers/` |
| `app/Models/User.php` | `app/Models/User.ts` |
| `DB::table(...)` | `Database.raw(...)` |
| `php artisan migrate` | `bun run migrate` |
| `php artisan db:seed` | `bun run seed` |
| `resources/views/*.blade.php` | `resources/views/*.eta` |
| `Queue::push(...)` | `Queue.dispatch(...)` |
| `php artisan serve` | `bun run dev` |
| `php artisan test` | `bun test` |

## Routing

Route dipisah menjadi web (HTML) dan API (JSON) — sama seperti Laravel.

```ts
// routes/web.ts
export function registerWebRoutes(app: AppHono, container: AppContainer): void {
  const home = new HomeController(container);
  const users = new UserController(container);

  app.get("/", home.index);
  app.get("/users", users.webIndex);
}
```

```ts
// routes/api.ts
app.get("/api/health", health.index);          // publik

app.use("/api/users/*", authenticate(container.config)); // dilindungi token
app.get("/api/users", users.apiIndex);
app.post("/api/users", users.store);
```

Prefix yang dilindungi didaftarkan di `PROTECTED_PREFIXES` (`routes/api.ts`).
Route `/api/*` yang tidak dikenal tetap menghasilkan **404 JSON**, bukan 401.

## Middleware

Middleware global ada di `app/Http/Middleware/index.ts`:

| Middleware | Fungsi |
| --- | --- |
| `requestId()` | `x-request-id` atau UUID per request, tersedia via `c.get("requestId")` |
| `requestLogger()` | Log method, path, status, durasi (dimatikan saat test) |
| `cors()` | CORS untuk semua route API |
| `onError` | `HttpError` → JSON/HTML dengan status tepat; stack trace saat debug |
| `notFound` | 404 HTML untuk web, JSON untuk `/api` |

Auth token:

```ts
import { authenticate } from "../app/Http/Middleware/auth";

app.use("/api/users/*", authenticate(container.config));
```

```bash
curl -H "Authorization: Bearer dev-secret-token" localhost:3000/api/users
```

## Controller

Controller menerima container (config, db, queue) dan punya helper `render()`.

```ts
import { Controller } from "./Controller";
import { HttpError } from "../../Support/HttpError";
import { User, type UserRow } from "../../Models/User";
import type { AppContext } from "../context";

export class UserController extends Controller {
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const user = await User.find<UserRow>(id);
    if (!user) throw HttpError.notFound(`User ${id} tidak ditemukan`);
    return c.json({ data: user });
  };
}
```

`HttpError` menjaga response konsisten:

```ts
throw HttpError.notFound("Tidak ada");
throw HttpError.unauthorized();
throw HttpError.unprocessable("Payload tidak valid", parsed.error.flatten());
```

## Model

Model adalah instance dari `BaseModel` (pola ActiveRecord ringan):

```ts
import { User, type UserRow } from "../app/Models/User";

const user = await User.create<UserRow>({ name: "Budi", email: "budi@example.com" });
const found = await User.find<UserRow>(user.id);
const admins = await User.where<UserRow>("role", "admin");
const page = await User.paginate<UserRow>(2, 15);
const total = await User.count();

await User.update(user.id, { role: "admin" });
await User.delete(user.id);
```

Membuat model baru:

```ts
import { BaseModel } from "./BaseModel";

export class CommentModel extends BaseModel {
  readonly table = "comments";
  readonly fillable = ["post_id", "body"]; // kolom yang boleh diisi massal
}

export const Comment = new CommentModel();
```

Yang sudah ditangani `BaseModel`:

- `fillable` → mencegah mass assignment (`is_admin` diabaikan, `id` tidak bisa ditimpa).
- `created_at` / `updated_at` otomatis (ISO string).
- Validasi nama kolom → aman dari injeksi identifier.
- `paginate()` mengembalikan `{ data, total, page, perPage, lastPage }`.

## Database & migration

Aplikasi hanya bergantung pada `DatabaseDriver` (`app/Database/types.ts`):

| Runtime | Driver |
| --- | --- |
| Bun dev / CLI / test | `BunSqliteDriver` — `bun:sqlite` |
| Cloudflare Workers | `D1Driver` — Cloudflare D1 (SQLite) |

### Raw query

```ts
import { Database } from "../app/Database/Database";

const rows = await Database.raw<{ id: number; email: string }>(
  "SELECT id, email FROM users WHERE role = ? ORDER BY id DESC LIMIT ?",
  ["admin", 10],
);

const { lastInsertId, changes } = await Database.execute(
  "UPDATE users SET role = ? WHERE id = ?",
  ["admin", 1],
);

const user = await Database.first("SELECT * FROM users WHERE email = ?", ["a@b.c"]);
```

Lewat model:

```ts
const rows = await User.raw("SELECT COUNT(*) AS total FROM users");
const users = await User.withPostCounts(); // JOIN users → posts
```

### Migration

Migration berupa modul TypeScript agar portable ke Workers (tanpa filesystem):

```ts
// database/migrations/0004_create_comments.ts
import type { Migration } from "../../app/Database/Migrator";

export const migration: Migration = {
  name: "0004_create_comments",
  up: [
    `CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );`,
  ],
  down: ["DROP TABLE IF EXISTS comments;"],
};
```

Daftarkan di `database/migrations/index.ts`, lalu:

```bash
bun run migrate            # apply pending
bun run migrate:status     # applied vs pending
bun run migrate:rollback   # rollback 1 terakhir (menjalankan `down`)
bun run db:fresh           # rollback semua + migrate ulang
```

## View (Blade-like)

Template memakai [Eta](https://eta.js.org). Sintaksnya mirip Blade:

```eta
<% layout("layouts/app.eta", { title: "Users" }) %>

<h1>Users</h1>
<% if (it.users.length === 0) { %>
  <p>Belum ada user.</p>
<% } else { %>
  <ul>
    <% it.users.forEach((user) => { %>
      <li><%= user.email %></li>
    <% }); %>
  </ul>
<% } %>
```

| Eta | Blade | Keterangan |
| --- | --- | --- |
| `<%= nilai %>` | `{{ $nilai }}` | escape HTML (anti XSS) |
| `<%~ nilai %>` | `{!! $nilai !!}` | raw output |
| `<% kode %>` | `@php ... @endphp` | eksekusi JS |
| `layout("layouts/app.eta")` | `@extends` | layout |
| `include("partials/nav.eta", it)` | `@include` | partial |

Render dari controller:

```ts
return c.html(this.render("users/index.eta", { title: "Users", users }));
```

> **Kenapa precompile?** Eta default meng-compile template saat runtime dengan
> `new Function()`, dan Cloudflare Workers melarang dynamic code generation
> (`EvalError: Code generation from strings disallowed`). `bun run build:views`
> mengubah semua `.eta` menjadi fungsi JS murni di
> `resources/views/generated/templates.ts` (di-commit agar IDE/`tsc` langsung jalan).
> Jalankan ulang perintah itu setiap kali menambah/mengubah view.

## Queue & job

Dispatch job dari mana saja:

```ts
import { Queue } from "../app/Queue/Queue";

await Queue.dispatch("send-welcome-email", { email, name, userId });
```

Menambah job — satu entry di `app/Queue/Jobs/index.ts`:

```ts
export const jobs: Record<string, JobHandler> = {
  "nama-job": async (payload) => {
    // pekerjaan asynchronous di sini
  },
};
```

Driver:

| Runtime | Driver | Perilaku |
| --- | --- | --- |
| Bun dev / test | `MemoryQueueDriver` | diproses tiap 100ms; `drain()` untuk test |
| Cloudflare | `CloudflareQueueDriver` | producer `send()`, consumer `queue()` |

Consumer (`app/Queue/Consumer.ts`) otomatis `ack()` jika job sukses dan `retry()`
jika melempar error.

```bash
curl -X POST localhost:3000/api/jobs/welcome-email \
  -H "content-type: application/json" \
  -H "Authorization: Bearer dev-secret-token" \
  -d '{"email":"budi@example.com","name":"Budi"}'

curl -H "Authorization: Bearer dev-secret-token" localhost:3000/api/jobs
```

## Testing

Test memakai SQLite in-memory + queue in-memory, tanpa menyalakan server
(via `app.request()`). Cepat dan tidak menyentuh file.

```ts
import { beforeAll, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});

test("membuat user", async () => {
  const res = await ctx.app.request("/api/users", {
    method: "POST",
    ...jsonRequest({ name: "Budi", email: "budi@example.com" }, ctx.authHeaders),
  });

  expect(res.status).toBe(201);
  expect(ctx.queue.size).toBe(1); // job welcome email masuk antrean
});
```

```bash
bun test               # semua (44 test)
bun test tests/http    # hanya HTTP e2e
bun run test:watch
```

Cakupan saat ini: route web/HTML, 404 HTML & JSON, auth 401, validasi 422,
CRUD user, post + relasi author, raw query JOIN, model (CRUD/paginate/fillable),
migrator (idempotent/status/rollback/fresh), queue (dispatch/drain/failure/
ack-retry), dan view engine.

## Deploy ke Cloudflare

```bash
# 1. login
bunx wrangler login

# 2. buat database D1, lalu salin database_id ke wrangler.toml
bunx wrangler d1 create horrra

# 3. buat queue
bunx wrangler queues create horrra-default

# 4. secret production (jangan pakai nilai default di wrangler.toml)
bunx wrangler secret put APP_API_TOKEN

# 5. deploy
bun run deploy
```

Catatan:

- `APP_AUTO_MIGRATE=1` menjalankan migrasi saat isolate pertama boot. Aman diulang
  (insert migration duplikat diabaikan). Untuk produksi serius, set
  `APP_AUTO_MIGRATE=0` dan jalankan migrasi sekali lewat CI/deploy step.
- `bun run preview` (`wrangler dev --local`) menyimulasikan D1 dan Queues secara lokal.
- Self-hosted di VPS? `bun run start`.

## Konfigurasi

| Variable | Default | Keterangan |
| --- | --- | --- |
| `APP_NAME` | `Horrra` | Nama aplikasi di template |
| `APP_ENV` | `development` | `development` / `production` / `test` |
| `APP_DEBUG` | `true` di dev | Kirim stack trace error ke response |
| `APP_API_TOKEN` | `dev-secret-token` | Token middleware auth (`Bearer`) |
| `APP_AUTO_MIGRATE` | `true` di non-prod | Migrasi otomatis saat boot |
| `APP_QUEUE_NAME` | `horrra-default` | Nama queue (informatif) |
| `PORT` | `3000` | Port Bun server |
| `DB_FILE` | `storage/database.sqlite` | Lokasi SQLite lokal |

Bun otomatis membaca `.env`. Di Workers gunakan `[vars]` (`wrangler.toml`) atau
`wrangler secret` untuk nilai sensitif.

## Roadmap

- [x] Routing web/API, middleware, auth token
- [x] Model ActiveRecord + raw query
- [x] Migration (migrate/status/rollback/fresh) untuk SQLite & D1
- [x] Queue (in-memory & Cloudflare Queues)
- [x] Template Eta dengan layout & partials
- [x] Test HTTP/model/migration/queue/view
- [ ] CLI `horrra` (`horrra new`, `horrra make:model`, `horrra make:controller`)
- [ ] Publish paket inti ke npm
- [ ] Session/JWT auth, rate limiting
- [ ] `Database.transaction()` portable (D1 `batch`)
- [ ] Cron Trigger (`scheduled()`) untuk job terjadwal

## Kontribusi

Pull request dan issue terbuka untuk siapa saja.

1. Fork lalu buat branch: `git checkout -b feat/nama-fitur`
2. Pastikan `bun run typecheck` dan `bun test` hijau.
3. Commit dengan pesan yang jelas, buka PR ke `main`.

Untuk perubahan besar, buka issue dulu agar arahnya bisa didiskusikan.

## Lisensi

Horrra dirilis di bawah [MIT License](LICENSE).

Dibangun di atas [Hono](https://hono.dev), [Eta](https://eta.js.org), dan
[Cloudflare Workers](https://workers.cloudflare.com). Terinspirasi oleh
[Laravel](https://laravel.com) — tanpa afiliasi dengan Laravel atau Hono.
