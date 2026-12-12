# Laravel parity

An honest inventory of Laravel basics against what Horrra ships today.
Legend: **yes** means usable and comparable, **partial** means present but minimal,
**no** means not implemented yet.

Current tally: **45 yes, 8 partial, 19 no**. The remaining gaps are mostly scale
features (query builder chaining, soft deletes, broadcasting, asset pipeline) rather than
missing fundamentals. Each gap worth a pull request lives in the
[roadmap](../README.md#roadmap).

### Foundation and HTTP

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Routing (all verbs), parameters | yes | `routes/web.ts`, `routes/api.ts` |
| Route groups, prefixes | partial | prefix middleware is registered by hand |
| Named routes, `route()` | yes | `createRouter()` plus `route()` |
| `route:list` | yes | `bun run routes` |
| Middleware (global and per route) | yes | requestId, logger, cors, session, JWT, rate limit |
| Middleware groups and aliases | no | every middleware is registered explicitly |
| Resource routes and controllers | no | routes are written out |
| Request object and input | partial | Hono's `c.req` directly |
| Validation (`Validator`, `FormRequest`) | yes | `formRequest(schema).validate(c)`, one error shape |
| JSON and HTML responses | yes | `c.json`, `c.html`, `c.body` |
| Redirects and flash | yes | `redirectTo`, `redirectRoute`, `redirectBack`, `redirectWith` |
| Cookie helpers | yes | `readCookie`, `writeCookie`, `forgetCookie` with safe defaults |
| File uploads | yes | image and PDF, magic byte checks, local and R2 (buffered in memory) |
| Error handling, 404 and 500 pages | yes | `HttpError` plus `onError` |
| CORS | yes | |

### Security and auth

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Password hashing | yes | PBKDF2-SHA256, legacy sha256 still verifies |
| Encryption (`Crypt`) | yes | AES-256-GCM over `APP_KEY`, `v1.<iv>.<ciphertext>` |
| Session auth | yes | web guard with redirect and intended path, plus database, file, memory, and cache stores |
| JWT | yes | HS256/384/512 with rotating refresh tokens |
| Guards and providers | no | two fixed middlewares instead |
| Remember me | yes | selector/validator cookie with rotation |
| Session GC | yes | lottery on the request path plus an hourly scheduled prune |
| CSRF tokens | yes | session token, header or `_token`, `/api/*` exempt |
| Security headers | yes | CSP, HSTS, nosniff, frame deny, body limits (not a Laravel default) |
| Authorization (Gate, Policy) | yes | `app/Auth`, `authorize()` in controllers |
| Rate limiting | yes | fixed window per scope, 429 with headers |
| Per user API tokens (Sanctum-like) | partial | one global `APP_API_TOKEN` |
| Email verification, password reset, 2FA | no | |

### Data

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Migrations, batches, rollback/step/reset/refresh | yes | |
| Schema builder (create, alter, drop, FK, index) | yes | |
| Change column, rename column, drop index or FK | no | |
| Seeders with an auto registry | yes | |
| Model factories | yes | `database/factories`, `users()` / `posts()` helpers |
| Query builder chaining (`DB::table()->where()`) | no | raw SQL plus model helpers |
| ActiveRecord CRUD | yes | |
| Relationships (`hasMany`, `belongsTo`) | yes | `app/Models/relations.ts` |
| Soft deletes | no | |
| Transactions | yes | portable batch for D1 |
| Pagination | partial | `paginate()` with manual meta, no links |
| Casts, accessors, observers | no | |
| Multiple connections | no | one active driver |

### Views

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Template engine | yes | Eta |
| Layouts and partials | yes | |
| Components and slots | partial | includes only |
| View composers and shared data | partial | `render()` injects app name and env |
| Localization | yes | `app/Lang` catalogs, `t()` with `:params`, fallback locale |
| Asset pipeline (Vite) | no | |

### Storage, cache, sessions

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Filesystem drivers | yes | local, R2, memory |
| Public disk and public URLs | partial | files are streamed by an authenticated controller |
| Temporary or signed URLs | no | |
| Image manipulation | no | |
| Cache facade (`get`, `put`, `remember`, `increment`) | yes | `app/Cache`, memory plus Redis, KV, and Upstash drivers |
| Sessions with flash, regenerate, invalidate | yes | |

### Async and integrations

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Queues with a job registry | yes | memory and Cloudflare Queues |
| Retry and backoff | yes | `QUEUE_MAX_ATTEMPTS` / `QUEUE_BACKOFF`, memory driver and consumer |
| Failed jobs table | yes | `failed_jobs` plus `queue:failed`, `retry`, `forget`, `flush` |
| Job chaining, batching, delays | no | |
| Scheduler and cron triggers | yes | task registry plus `scheduled()` |
| Mail (`Mail::send`, drivers) | yes | `app/Mail`, log, Resend, and memory drivers |
| Notifications | yes | `app/Notifications`, mail and database channels |
| Events and listeners | no | |
| Broadcasting and websockets | no | |
| HTTP client | partial | native `fetch`, no retry or timeout wrapper |
| PDF and Excel export | no | |

### Tooling and DX

| Laravel | Horrra | Notes |
| --- | --- | --- |
| Artisan-like CLI | yes | `horrra run`, `migrate`, `seed`, `schedule` |
| `make:*` generators | yes | model, controller, migration, seeder |
| Project scaffolding | yes | `bun create` plus `bun run scaffold` |
| Env based config | yes | |
| Config caching | no | |
| Log channels | yes | `console`, `json`, and `memory` through the `Log` facade |
| Debug tooling (Telescope-like) | no | stack traces in debug mode only |
| HTTP tests | yes | 472 tests in the repository, through `app.request()` |
| Factories in tests | yes | `database/factories` |
| Typecheck, CI, npm publishing | yes | 0.4.0 published, provenance enabled |
