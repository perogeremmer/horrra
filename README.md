# Horrra

**A Laravel-flavored Hono starter for Bun and Cloudflare Workers.**
Routing, middleware, controllers, models, migrations, queues, and Blade-like templates.
One codebase, two runtimes.

[![CI](https://github.com/perogeremmer/horrra/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/perogeremmer/horrra/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Bun](https://img.shields.io/badge/Bun-%E2%89%A51.1-black?logo=bun&logoColor=white)](https://bun.sh)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)

> **Status: 0.x (experimental).** APIs and structure may change before 1.0.
> Horrra is currently a *starter kernel* on top of [Hono](https://hono.dev) rather than a
> standalone framework. See the [roadmap](#roadmap).

## Table of contents

- [Why Horrra](#why-horrra)
- [Requirements](#requirements)
- [Installation](#installation)
- [Running the app](#running-the-app)
- [Available commands](#available-commands)
- [CLI](#cli)
- [Package](#package)
- [Scaffolding](#scaffolding)
- [Upgrading](#upgrading)
- [Generators](#generators)
- [Directory structure](#directory-structure)
- [Routing](#routing)
- [Middleware](#middleware)
- [Controllers](#controllers)
- [Validation](#validation)
- [CSRF and web helpers](#csrf-and-web-helpers)
- [Authentication](#authentication)
- [Authorization](#authorization)
- [Sessions](#sessions)
- [Models](#models)
- [Database & migrations](#database--migrations)
- [Seeders](#seeders)
- [Views (Blade-like)](#views-blade-like)
- [Uploads](#uploads)
- [Cache](#cache)
- [Rate limiting](#rate-limiting)
- [Queues & jobs](#queues--jobs)
- [Scheduled tasks](#scheduled-tasks)
- [Mail and notifications](#mail-and-notifications)
- [Encryption, localization, and logging](#encryption-localization-and-logging)
- [Testing](#testing)
- [Deploying to Cloudflare](#deploying-to-cloudflare)
- [Configuration](#configuration)
- [Laravel → Horrra mapping](#laravel--horrra-mapping)
- [Laravel parity](#laravel-parity)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Why Horrra

- **Familiar layout.** `app/`, `routes/`, `database/migrations/`, and `resources/views/`
  follow the Laravel flow: *route → middleware → controller → model → view*.
- **Laravel-style database workflow.** Schema builder, migration batches with batch
  rollback, and idempotent seeder classes.
- **Optional Artisan-like CLI.** `horrra run`, `horrra migrate`, `horrra seed`, or just
  keep using `bun run`.
- **One codebase, two runtimes.** Develop with `bun:sqlite` and an in-memory queue; deploy to
  Cloudflare Workers with **D1** and **Cloudflare Queues**: controllers and models stay
  untouched.
- **No heavyweight ORM.** A small ActiveRecord-style model layer, with raw SQL as a
  first-class escape hatch.
- **Templates that just work.** [Eta](https://eta.js.org) (Blade-like) with layouts and
  partials, precompiled so they run inside Workers.
- **Few dependencies.** Hono, Eta, and Zod. Everything else is Web Platform API.

```
Bun (development)                        Cloudflare Workers (production)
─────────────────                        ──────────────────────────────
src/server.ts                            src/worker.ts
Bun.serve(app.fetch)                     fetch handler + queue consumer
BunSqliteDriver  (storage/*.sqlite)      D1Driver (serverless SQLite)
MemoryQueueDriver                        CloudflareQueueDriver
        └──────────────┬─────────────────────────┘
                       ▼
                app/Kernel.ts
        middleware → routes → controllers → models → database
        views: resources/views/**/*.eta (precompiled)
```

## Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| [Bun](https://bun.sh) | ≥ 1.1 | dev runtime, tests, and CLI |
| Cloudflare account | n/a | deploy only (optional for development) |

`wrangler` ships in `devDependencies`; no global install needed.

## Installation

### Create a new project (recommended)

```bash
bun create perogeremmer/horrra my-app
cd my-app
bun run dev
```

Bun copies the template, renames `package.json`, initializes a git repository, and installs
dependencies. Copy `.env.example` to `.env` only if you want to change the defaults, since
the app boots without it. [Scaffolding](#scaffolding) covers the npm template, the flags,
and the maintainer helper for local checkouts.

### Or clone the starter manually

```bash
# 1. clone the starter
git clone https://github.com/perogeremmer/horrra.git my-app
cd my-app

# 2. install dependencies
bun install

# 3. set up environment (optional, sensible defaults are built in)
cp .env.example .env

# 4. start the app
bun run dev

# 5. optional: register the `horrra` CLI globally
bun link
```

Open <http://localhost:3000>.

After `bun link`, the same commands are available without `bun run`:

```bash
horrra run        # = bun run dev
horrra migrate
horrra test
```

`~/.bun/bin` must be on your `PATH` for the linked binary to be found.

On first boot Horrra creates `storage/database.sqlite` and applies every pending migration
(`APP_AUTO_MIGRATE=1` by default outside production).

## Running the app

```bash
bun run dev      # dev server with watch, http://localhost:3000
bun run start    # no watch
bun run seed     # sample data (3 users, 3 posts)
```

Endpoints you can try immediately:

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | - | Home page (Eta) with database stats |
| `GET` | `/users` | - | Server-rendered users table |
| `GET` | `/api/health` | - | Checks for database, queue, session, storage, and mail (503 when the database fails) |
| `GET` | `/api/health/live` | - | Liveness probe, never touches dependencies |
| `GET` | `/api/health/ready` | - | Readiness probe, runs `SELECT 1` |
| `GET` | `/api/users` | Bearer | Paginated user list |
| `POST` | `/api/users` | Bearer | Create user (Zod validation) + dispatch job |
| `GET` | `/api/users/:id` | Bearer | User detail |
| `DELETE` | `/api/users/:id` | Bearer | Delete user |
| `GET` | `/api/users/:id/posts` | Bearer | Posts by user |
| `GET` | `/api/posts` | Bearer | Post list |
| `POST` | `/api/posts` | Bearer | Create post |
| `GET` | `/api/raw/users` | Bearer | Raw SQL example: JOIN + aggregate |
| `GET` | `/api/jobs` | Bearer | Registered jobs + recent activity |
| `POST` | `/api/jobs/welcome-email` | Bearer | Dispatch a job onto the queue |
| `POST` | `/api/auth/register` | - | Create an account, returns a JWT and starts a session |
| `POST` | `/api/auth/login` | - | Exchange email + password for an access and refresh token |
| `POST` | `/api/auth/refresh` | - | Rotate the refresh token and issue a new pair |
| `GET` | `/api/auth/me` | JWT | Current user from the token claims |
| `GET` | `/api/auth/session` | Cookie | Current user from the session |
| `POST` | `/api/auth/logout` | JWT + Cookie | Invalidate the session and return a fresh id |
| `POST` | `/api/auth/sessions/logout-others` | JWT | Revoke the other sessions and remember tokens of this user |
| `POST` | `/api/uploads` | JWT | Upload an image or PDF (multipart, field `file`) |
| `GET` | `/api/uploads` | JWT | List your uploads |
| `GET` | `/api/uploads/:id` | JWT | Stream the stored file |
| `DELETE` | `/api/uploads/:id` | JWT | Delete the row and the file |

`Bearer` means the legacy `APP_API_TOKEN` middleware (`dev-secret-token` in development);
`JWT` means a token from `/api/auth/login`.

```bash
curl http://localhost:3000/api/health

curl -H "Authorization: Bearer dev-secret-token" http://localhost:3000/api/users

curl -X POST http://localhost:3000/api/users \
  -H "content-type: application/json" \
  -H "Authorization: Bearer dev-secret-token" \
  -d '{"name":"Budi","email":"budi@example.com","password":"rahasia123"}'
```

## Health checks

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Full summary: database (with migration counts), queue, session, storage, and mail |
| `GET /api/health/live` | Liveness only, safe for orchestrators, no dependency calls |
| `GET /api/health/ready` | Readiness: runs `SELECT 1` against the database |

`/api/health` answers `503` with `status: "degraded"` when the database probe fails, and it
only probes the database because that is the dependency that can fail synchronously. Drivers
for the other checks come from the container, so the payload reflects what the app actually
uses.

In production without `APP_DEBUG`, the payload is reduced to `status`, `time`, and
`requestId`, so a public endpoint does not advertise drivers or migration counts. Set
`APP_DEBUG=1` on an internal deployment when you want the full detail.

## Available commands

`bun run <script>` is Bun's script runner and always works (CI uses it). Every command
below is also available as `horrra <command>` once you run `bun link`, see [CLI](#cli).

| Command | Purpose |
| --- | --- |
| `bun run dev` | Dev server with watch |
| `bun run start` | Server without watch |
| `bun run build` | Precompile views + regenerate migration/seeder registries |
| `bun run build:views` | Precompile `resources/views/**/*.eta` |
| `bun run build:migrations` | Regenerate `database/migrations/index.ts` |
| `bun run build:seeders` | Regenerate `database/seeders/index.ts` |
| `bun run make:model Post` | Generate `app/Models/Post.ts` |
| `bun run make:controller Post` | Generate `app/Http/Controllers/PostController.ts` |
| `bun run make:migration create_posts` | Generate a migration and refresh the registry |
| `bun run make:seeder Post` | Generate `database/seeders/PostSeeder.ts` and register it |
| `bun run upgrade` | Diff this project against a newer template (dry run, `--apply` writes) |
| `bun run scaffold my-app` | Create a project from this checkout (maintainers/offline) |
| `bun run create-horrra my-app` | Run the `create-horrra` package from this checkout |
| `bun run migrate` | Run pending migrations as a new batch |
| `bun run migrate:status` | Show applied batches and pending migrations |
| `bun run migrate:rollback` | Roll back the last batch |
| `bun run migrate:rollback --step=2` | Roll back the last 2 migrations |
| `bun run migrate:refresh` | Roll everything back, then migrate again |
| `bun run migrate:reset` | Roll everything back (no migrate) |
| `bun run db:fresh` | Alias of `migrate:refresh` |
| `bun run seed` | Run `DatabaseSeeder` |
| `bun run seed --class=UserSeeder` | Run a specific seeder |
| `bun run schedule` | Run every scheduled task once (`--cron="0 * * * *"` for one) |
| `bun run schema:check` | Verify `database/schema.ts` against the migrations |
| `bun run routes` | List registered routes and their names |
| `bun run queue:failed` | List failed jobs |
| `bun run queue:retry --id=3` | Retry one failed job (`--all` for every row) |
| `bun run queue:forget --id=3` | Delete one failed job |
| `bun run queue:flush` | Delete every failed job |
| `bun run cf-typegen` | Generate Cloudflare binding types (`wrangler types`) |
| `bun test` | Run all tests |
| `bun run test:watch` | Tests in watch mode |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run deploy` | `bun run build` + `wrangler deploy` |
| `bun run preview` | Local Workers simulation with D1 and Queues |

## CLI

`bun run <script>` has no setup cost and is what CI uses. If you want a more
Laravel/Artisan-like workflow, link the bundled `horrra` binary once:

```bash
bun link          # or: bun run link
horrra --version  # horrra 0.8.0
horrra --help
```

The CLI is a thin wrapper around package.json scripts, with no magic and no hidden build steps:

```bash
horrra upgrade                    # compare with the latest release (dry run)
horrra run                        # bun run dev
horrra serve                      # bun run start
horrra migrate                    # apply pending migrations
horrra migrate:status
horrra migrate:rollback --step=2
horrra migrate:refresh
horrra seed --class=UserSeeder
horrra make:model Post
horrra make:controller Post
horrra make:migration create_posts
horrra make:seeder Post
horrra test
horrra typecheck
```

Aliases: `run` = `dev`, `serve` = `start`. Any other package.json script can be invoked
directly too (`horrra test:watch`, `horrra cf-typegen`, `horrra deploy`).

`horrra upgrade` is the one built-in command: it runs from the CLI's own copy, so
`bunx horrra upgrade` can upgrade a project scaffolded by an older version.

Why keep both? Linking is opt-in and machine-specific, while `bun run` works in any
checkout and in CI without a global install. `horrra <command>` simply spawns
`bun run <script>` in the current project directory and forwards stdio and the exit code.

## Package

Two packages are published from this repository:

| Package | Purpose | Source |
| --- | --- | --- |
| `horrra` | the CLI (`bunx horrra --help`) and the template source | repository root |
| `create-horrra` | `bun create horrra my-app` | `packages/create-horrra` |
| `@horrra/core` | the framework runtime, installed as a dependency | `packages/core` |

Installing `horrra` as an application dependency is not part of the normal flow; apps are
created with `bun create` (see [Scaffolding](#scaffolding)).

Releasing is tag based, one tag per package:

```bash
# 1. bump the version and commit
# 2. tag and push
git tag v0.5.0                     # publishes horrra
git push origin v0.5.0

git tag create-horrra-v0.1.0       # publishes create-horrra
git push origin create-horrra-v0.1.0

git tag core-v0.1.0                # publishes @horrra/core
git push origin core-v0.1.0
```

`@horrra/core` must be published **before** a `horrra` tag: the template imports it at
runtime, so the release workflow refuses to publish a `horrra` version whose
`@horrra/core` range does not resolve on npm.

A brand new package name goes through npm's staged publish: the CLI reports success, but the
registry serves a `0.0.0-stage` placeholder until the release is approved in the npm web UI.
Approve it (the package shows a pending release for the org owner) and wait until
`npm view @horrra/core version` prints the real version before tagging the template.

The [Release workflow](.github/workflows/release.yml) and the
[create-horrra workflow](.github/workflows/release-create.yml) check that the tag matches the
package version, then run build, typecheck, tests, and `npm publish --provenance`. Both need
an npm token stored as the repository secret `NPM_TOKEN`:

```bash
gh secret set NPM_TOKEN          # paste the token when prompted
```

For a manual publish from your machine, log in first (`npm login`, or add the token to
`~/.npmrc`) and run `npm publish --access public`. Never commit a token.

## Scaffolding

Creating a project is a package-manager job, not a CLI job: the same split Laravel has
between `composer create-project` and `php artisan`. Nothing needs to be installed first:

```bash
bun create horrra my-app
cd my-app
bun run dev
```

That runs [`create-horrra`](packages/create-horrra), which asks which starter you want,
downloads the published `horrra` template, rewrites `package.json` for your app name, writes
`.env` from `.env.example`, initializes git, and runs `bun install`. It also writes a
`.gitignore` because npm tarballs cannot carry one, and it skips the starter's release
workflows.

### Starter variants

```
? Which starter do you want?

  1) full     framework + auth + posts, uploads, notifications, jobs, users CRUD
  2) minimal  framework + auth only, no demo domain
  3) api      JSON only: no views, no web routes, no demo domain

Choose [1/2/3] (default: 1):
```

| | `full` (default) | `minimal` | `api` |
| --- | --- | --- | --- |
| Framework, session, rate limit, queue, health | yes | yes | yes |
| JWT API, user seeds | yes | yes | yes |
| Login page, dashboard, HTML routes, views | yes | yes | removed |
| Posts, uploads, notifications, jobs, users CRUD | yes | removed | removed |
| Demo tables (`posts`, `uploads`, `activity_logs`) and migrations | yes | removed | removed |
| Factories/seeders for the demo | yes | removed | removed |

An `api` project answers JSON everywhere: the 404 and error handlers fall back to JSON when no
views are registered, so `GET /` returns a JSON 404 instead of crashing.

- `--minimal`, `--api`, and `--full` skip the prompt, which is what CI should use. Piped or
  non-interactive runs default to `full`, so nothing blocks waiting for input.
- All variants come from **one template**. The demo domain is removed and the wiring in the
  remaining files is stripped at `@demo:start` / `@demo:end`; the HTML layer uses
  `@web:start` / `@web:end`.
- `.horrra.json` records `variant` and an `excluded` list, and `horrra upgrade` never adds
  those paths back. Upgrades diff a project against the same variant of the new template, so
  upstream fixes still arrive without the demo or the web layer returning.

Prefer no helper? Bun can copy the GitHub template directly, but you get the **repository
as-is**: the full test suite, `docs/`, the CI workflows, and `packages/core` linked through
the `workspaces` field, so the framework comes from that local copy instead of npm. That is
handy when you want to hack on the starter, and `create-horrra` is the route for a clean app.

```bash
bun create perogeremmer/horrra my-app
cd my-app
cp .env.example .env      # there is no .env, the repository ignores it
bun run migrate
```

Bun names the project after the directory. There is no `.horrra.json`, so the first
`horrra upgrade` needs a baseline: `bunx horrra upgrade --from=0.8.1`.

Options for `create-horrra`:

| Flag | Effect |
| --- | --- |
| `--dir=<path>` | Where to create the project (default: current directory) |
| `--template=<dir\|git-url>` | Use a local checkout or git repository instead of npm |
| `--template=horrra@0.4.0` | Pin a published template version |
| `--no-install` | Skip `bun install` |
| `--no-git` | Skip `git init` |
| `--force` | Continue when the target directory is not empty |
| `--minimal` | Framework + auth only, no demo domain |
| `--api` | JSON only: no views, no web routes, no demo domain |
| `--full` | Framework + auth + the demo domain (default) |
| `--variant=<full\|minimal\|api>` | Explicit variant, same as the flags |

### From a local checkout (maintainers / offline)

When you are working on the starter itself and want a project from the *current* working
tree (including uncommitted changes), use the bundled helper:

```bash
bun run scaffold my-app                 # ./my-app + bun install (links packages/core)
bun run scaffold api --dir=~/code       # ~/code/api
bun run scaffold demo --no-install      # skip bun install
bun run scaffold demo --template=/path/to/horrra
```

| Flag | Effect |
| --- | --- |
| `--dir=<path>` | Where to create the project (default: current directory) |
| `--template=<dir\|git-url>` | Source template (default: this checkout, else the GitHub repo) |
| `--no-install` | Skip `bun install` |
| `--force` | Continue when the target directory is not empty |
| `--minimal` | Framework + auth only, no demo domain |
| `--api` | JSON only: no views, no web routes, no demo domain |
| `--full` | Framework + auth + the demo domain (default) |
| `--variant=<full\|minimal\|api>` | Explicit variant, same as the flags |

It copies the checkout while skipping `node_modules`, `.git`, `.wrangler`, `dist`,
`storage/*.sqlite`, `.dev.vars` and the template's own `.env`, then rewrites `package.json`
(`name`, `version`, `description`, and drops `homepage`, `repository`, `bugs`, `keywords`)
and writes `.env` from `.env.example`. Run `git init` afterwards, since the copied tree has
no repository.

`bun run scaffold` is deliberately *not* exposed as `horrra scaffold`: the `horrra` binary
only manages an existing project (the `php artisan` role). `create-horrra` is the end-user
path; this helper is for working on the starter itself.

## Upgrading

The scaffolders write `.horrra.json`: the template version plus the sha256 of every file as
delivered. `horrra upgrade` uses it for a three-way diff, so your own changes are never
overwritten.

```bash
horrra upgrade                       # dry run against the latest release
horrra upgrade --to=0.8.0            # pin a version
horrra upgrade --to=../horrra        # or a local checkout
horrra upgrade --apply               # write the safe changes, then:
bun install && bun run migrate && bun run build
```

- Files you did not touch are updated, added, or removed with the template.
- Files you changed are kept. When the template changed them too, the new version lands in
  `<path>.new` and you merge by hand. `--force` takes the template version and keeps a `.bak`.
- `package.json` is merged key by key: new scripts and dependencies are added, upstream
  version bumps apply only where you had not overridden them, and your extra dependencies
  stay.
- The report lists env keys missing from your `.env`. Nothing writes to `.env`.
- Database changes are ordinary migrations: `bun run migrate` applies only the new ones.

Projects scaffolded before 0.8.0 have no `.horrra.json`; pass `--from=<version>` once.
`bunx horrra upgrade` works there too, because the command runs from the CLI's own copy.

Full instructions, conflict resolution, and the tracked file rules: [UPGRADING.md](UPGRADING.md).
Release history: [CHANGELOG.md](CHANGELOG.md).

## Generators

`make:*` writes files that follow the same conventions as the rest of the project.
Nothing else needs to be registered by hand: migrations and seeders update their
`index.ts` registry automatically.

```bash
bun run make:model Post                # app/Models/Post.ts        (table: posts)
bun run make:controller Post           # app/Http/Controllers/PostController.ts
bun run make:migration create_posts    # database/migrations/0004_create_posts.ts
bun run make:seeder Post               # database/seeders/PostSeeder.ts
```

Flags:

| Flag | Effect |
| --- | --- |
| `--force` | Overwrite an existing file (refused otherwise) |
| `--table=posts` | Force the table name (model) or target table (migration) |
| `--plain` | Controller stub without the CRUD methods |

Details:

- **Names.** `Post`, `post`, and `blog-post` are equivalent; `post_model` → `PostModel`
  instance named `Post`. Table names come from a small pluralizer
  (`Post` → `posts`, `Category` → `categories`, `Person` → `people`).
- **Models** are generated with `BaseModel<Row>`; declare the table and columns in
  `database/schema.ts` next, because `bun run schema:check` compares that file with the
  migrations.
- **Controllers** import the model. If that model does not exist yet, the generator
  prints the `make:model` command to run next.
- **Migrations** get the next free `<number>_` prefix, and the file name shapes the
  generated body:

| Name | Generated |
| --- | --- |
| `create_posts` | `schema.create("posts", ...)` |
| `add_status_to_posts` | `schema.table("posts", ...)` + `dropColumn` rollback |
| `drop_posts` | `schema.drop("posts")` |
| anything else | a `schema.create` skeleton using the pluralized name |

- **Seeders** are written idempotent by default (they bail out when data exists) and
  land in the registry, so `bun run seed --class=PostSeeder` works immediately.

## Directory structure

```
app/                            # everything here is yours
  Auth/abilities.ts             # ability registry (what a role may do)
  Http/Controllers/             # Home, User, Post, Auth, WebAuth, Upload, Notification, Job, Health
  Kernel.ts                     # createApp(): wires container -> middleware -> routes
  Lang/                         # en.ts, id.ts, index.ts (registered into the framework)
  Models/                       # User, Post, Upload, Notification (extend BaseModel)
  Notifications/                # WelcomeNotification
  Scheduler/tasks.ts            # which tasks run, and on which cron
  Upgrade/                      # three-way diff behind `horrra upgrade`
.horrra.json                    # template provenance (version + file hashes)
bin/horrra.ts                   # CLI: run, upgrade, migrate, make:*, queue:*, route:list
database/
  factories/                    # UserFactory, PostFactory, UploadFactory
  migrations/                   # 0001 users ... 0012 remember_tokens
  migrations/index.ts           # auto-generated registry (do not edit)
  schema.ts                     # table shapes + row types (source of truth)
  seeders/                      # DatabaseSeeder, UserSeeder, PostSeeder
  seeders/index.ts              # auto-generated registry (do not edit)
docs/laravel-parity.md          # feature inventory against Laravel
packages/core/                  # @horrra/core, the framework as a dependency
  app/
    Auth/                       # Gate, refresh/remember tokens, auth model contract
    Cache/                      # Cache facade + memory/Redis/KV/Upstash stores
    Container.ts                # dependency container (config, db, queue, session, ...)
    Database/                   # facade, transaction, migrator, schema builder, drivers
    Http/                       # context, Csrf, FormRequest, Router, cookies, redirect, middleware
    Mail/                       # Mail facade: log, Resend, memory drivers
    Models/                     # BaseModel + relations
    Notifications/              # Notification base + Notifier
    Queue/                      # Queue facade, Consumer, Jobs, FailedJobs, drivers
    RateLimit/                  # RateLimiter + database and memory stores
    Scheduler/                  # Scheduler + locks
    Session/                    # Session + database, memory, file, cache stores
    Storage/                    # StorageDriver (local, R2, memory) + Uploader
    Support/                    # config, Crypt, jwt, hash, encoding, lang, logger, fileType
    Views/                      # Eta engine (templates are registered by the app)
packages/create-horrra/         # bun create horrra my-app (published separately)
resources/views/                # layouts, partials, home, users, auth, emails, errors
  generated/templates.ts        # precompiled Eta bundle (generated, do not edit)
routes/web.ts · routes/api.ts   # web (HTML) and api (JSON) routes
scripts/                        # build-*, make, scaffold, upgrade, migrate, seed, schedule, queue, routes
src/server.ts                   # Bun entry point
src/worker.ts                   # Cloudflare Workers entry point (fetch, queue, scheduled)
tests/                          # http, models, database, session, storage, mail, scheduler
```

## Routing

Routes are split into web (HTML) and API (JSON), the same way Laravel does it.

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
const router = createRouter(app);

router.get("api.health", "/api/health", health.index);      // public

app.use("/api/users/*", authenticate(container.config));    // token-protected
router.get("api.users.index", "/api/users", users.apiIndex);
router.post("api.users.store", "/api/users", users.store);

const jwt = authenticateJwt(container.config);              // JWT-protected
router.get("api.auth.me", "/api/auth/me", jwt, auth.me);
router.post("api.uploads.store", "/api/uploads", jwt, uploads.store);
```

Protected prefixes live in `PROTECTED_PREFIXES` (`routes/api.ts`).
Unknown `/api/*` routes still return a **404 JSON** response, not 401.

### Named routes

Every route is registered with a name, and the name builds the URL:

```ts
import { route } from "../app/Http/Router";

route("api.users.show", { id: 5 });   // "/api/users/5"
route("home");                         // "/"
```

`bun run routes` (or `horrra route:list`) prints what is registered:

```
METHOD  PATH                NAME
------  ------------------  ------------------
GET     /                   home
GET     /api/users          api.users.index
GET     /api/users/:id      api.users.show
```

- Parameters are validated: a missing `:id` or an unknown name throws with the list of
  available names, instead of returning a broken URL.
- Duplicate names are rejected unless the method and path are identical, which keeps a second
  app instance in the same process (tests) working.
- The command exits non-zero if a name points at a path that is no longer registered, so a
  refactor cannot silently break `route()`.
- Names are stable API for your own code: rename a path in `routes/*.ts` and every
  `route(...)` call follows.

## Middleware

Global middleware is registered in `@horrra/core/Http/Middleware` (`app` registers it):

| Middleware | Purpose |
| --- | --- |
| `requestId()` | Uses `x-request-id` or a UUID per request, available via `c.get("requestId")` |
| `requestLogger()` | Logs method, path, status, and duration (disabled in tests) |
| `cors()` | Configurable CORS (`CORS_ORIGINS`, `CORS_CREDENTIALS`) |
| `bodyLimit()` | 413 before a handler reads a body over `MAX_BODY_BYTES` |
| `securityHeaders()` | nosniff, frame DENY, referrer policy, CSP, HSTS in production |
| `onError` | `HttpError` → JSON/HTML with the right status; stack traces in debug |
| `notFound` | 404 HTML for web, JSON for `/api` |

### CORS, headers, and body limits

`CORS_ORIGINS` is a comma separated allow list. The default `*` mirrors the caller but
never allows credentials; setting `CORS_CREDENTIALS=true` with a wildcard is rejected at
boot, because browsers refuse that combination anyway.

Security headers are on by default (`SECURITY_HEADERS=0` turns them off). JSON responses get
`default-src 'none'`, HTML pages allow the inline styles the templates use, and HSTS is only
sent over HTTPS or in production so localhost does not get pinned to HTTPS.

`MAX_BODY_BYTES` (1 MiB) rejects oversized JSON and form bodies with `413` before the handler
runs. Multipart uploads are exempt because they are bounded by `UPLOAD_MAX_BYTES` instead.

Token authentication:

```ts
import { authenticate } from "@horrra/core/Http/Middleware/auth";

app.use("/api/users/*", authenticate(container.config));
```

```bash
curl -H "Authorization: Bearer dev-secret-token" localhost:3000/api/users
```

## Controllers

Controllers receive the container (config, db, queue, sessionStore, storage) and expose a
`render()` helper.

```ts
import { Controller } from "./Controller";
import { HttpError } from "@horrra/core/Support/HttpError";
import { User, type UserRow } from "../../Models/User";
import type { AppContext } from "../context";

export class UserController extends Controller {
  show = async (c: AppContext) => {
    const id = this.numericParam(c, "id");
    const user = await User.find(id);
    if (!user) throw HttpError.notFound(`User ${id} not found`);
    return c.json({ data: user });
  };
}
```

`HttpError` keeps error responses consistent:

```ts
throw HttpError.notFound("Not found");
throw HttpError.unauthorized();
throw HttpError.unprocessable("Invalid payload", parsed.error.flatten());
```

## Validation

Schemas stay Zod; the framework only adds one request object and one error shape.

```ts
import { z } from "zod";
import { formRequest } from "../app/Http/FormRequest";

const createUserRequest = formRequest(
  z.object({
    name: z.string().trim().min(1, "Name is required").max(100),
    email: z.string().trim().email("Invalid email").max(255),
    password: z.string().min(8, "Password must be at least 8 characters").max(200).optional(),
  }),
  "Invalid user data",
);

store = async (c: AppContext) => {
  const { name, email, password } = await createUserRequest.validate(c);
  // ...
};
```

Every failure answers `422` with the same body, so clients only parse one shape:

```json
{
  "error": {
    "message": "Invalid user data",
    "details": { "fields": { "email": ["Invalid email"], "name": ["Name is required"] } }
  }
}
```

- `validate(c)` reads the JSON body; a body that is not JSON is a validation failure, not a 500.
- `validateQuery(c)` reads the query string, which is why `page` and `per_page` use `z.coerce`:
  `?page=2&per_page=50` is parsed, `?page=0` is rejected. Root level errors land under `_`.
- Ready-made query requests live in `app/Http/requests.ts` (`paginationRequest`, `limitRequest`),
  shared by the user, post, and upload list endpoints.
- Errors thrown by the request are ordinary `HttpError`s, so `onError` keeps returning JSON for
  `/api/*` and HTML elsewhere.

## CSRF and web helpers

Routes that authenticate with the session cookie are protected against CSRF; `/api/*` is
exempt because it uses JWT or the API token.

```ts
import { csrfToken } from "../app/Http/Csrf";

// in a controller or view
const token = csrfToken(c);            // stable for the session, stored in it
```

The token reaches the browser three ways, all accepted by the middleware:

| Where | How |
| --- | --- |
| Header | `x-csrf-token: <token>` (handy for fetch) |
| Form field | `<input type="hidden" name="_token" value="...">` |
| JSON body | `{ "_token": "<token>" }` |

The default layout already exposes `<meta name="csrf-token">`, so client code can read it.
`csrfProtection()` runs globally for `POST`, `PUT`, `PATCH`, and `DELETE`; a mismatch answers
`403` with `{ error: { details: { code: "csrf_token_mismatch" } } }` on API paths and the HTML
error page elsewhere. Tokens are compared in constant time. Call `verifyCsrf(c)` yourself when
a controller needs the check mid-handler.

Cookie and redirect helpers keep the boring parts consistent:

```ts
import { forgetCookie, readCookie, writeCookie } from "../app/Http/cookies";
import { redirectBack, redirectRoute, redirectTo, redirectWith } from "../app/Http/redirect";

writeCookie(c, config, "theme", "dark", { maxAge: 60 }); // HttpOnly, SameSite=Lax, Secure in prod
readCookie(c, "theme");
forgetCookie(c, config, "theme");

return redirectRoute(c, "users.index");                   // 302 to /users
return redirectBack(c, "/fallback", 303);                 // Referer only when same host
return redirectWith(c, "/users", { status: "Saved" }); // flash + 303 (PRG)
```

`redirectBack` refuses a foreign `Referer`, so an attacker cannot bounce a form submission to
another site.

## Authentication

Two modes share one set of primitives: stateless JWT for APIs, cookie sessions for pages.

```ts
import { signJwt, verifyJwt } from "@horrra/core/Support/jwt";

const token = await signJwt(
  { sub: String(user.id), email: user.email, role: user.role },
  { secret: config.jwtSecret, issuer: config.jwtIssuer, expiresInSeconds: 3600 },
);

const { payload } = await verifyJwt(token, { secret: config.jwtSecret });
```

- HS256/384/512 through WebCrypto, so the same code runs on Bun and Workers.
- `verifyJwt` checks the signature, `exp`, `nbf`, `iss`, and `aud`. `alg: none` is rejected
  and only algorithms you allow are accepted.
- Protect a route with the middleware; it sets `c.get("user")` and `c.get("jwt")`:

```ts
const jwt = authenticateJwt(container.config);
app.get("/api/auth/me", jwt, handler);

const cookieAuth = authenticateSession(container);   // session-based alternative
app.get("/api/auth/session", cookieAuth, handler);
```

### Web login (session only)

HTML routes use the session cookie, the way Laravel's web guard does. The API keeps
`/api/auth/*` with JWT and refresh tokens.

| Route | Purpose |
| --- | --- |
| `GET /login` | Login form, with a CSRF token and the intended path |
| `POST /login` | Verify credentials, regenerate the session id, redirect |
| `POST /logout` | Invalidate the session |
| `GET /dashboard` | Protected page, redirects guests to `/login?next=...` |

```ts
// routes/web.ts
router.get("login.show", "/login", auth.showLogin);
router.post("login.store", "/login", auth.login);
router.post("logout", "/logout", auth.logout);
router.get("dashboard", "/dashboard", authenticateWeb(container), auth.dashboard);
```

- `authenticateWeb(container)` resolves `user_id` from the session and redirects to the login
  page, remembering where the browser wanted to go. `authenticateSession` still answers JSON
  for the API.
- Failed logins flash the error and the submitted email back to `/login` (PRG pattern) instead
  of returning JSON, and the form is protected by the CSRF middleware.
- `next` only accepts local paths: an absolute or protocol relative target falls back to
  `/dashboard`, so the parameter cannot bounce a user to another site.
- Sliding expiration applies here too, so a 2 day `SESSION_TTL` means 2 days idle, not 2 days
  from the last write.

### Session housekeeping

Laravel prunes sessions on a lottery during normal traffic; Horrra does both.

- `SESSION_LOTTERY=2/100` (default) means a request has a 2% chance of running
  `sessions.prune` in the background. Set `0/0` to rely on the scheduler only.
- `sessions.prune` also runs hourly as a scheduled task, so an idle deployment still cleans up.
- On Cloudflare the prune runs through `waitUntil`, so it never delays the response.

Other devices can be signed out from an authenticated API call:

```bash
curl -X POST localhost:3000/api/auth/sessions/logout-others \
  -H "Authorization: Bearer $TOKEN" \
  -H "Cookie: horrra_session=$SESSION"
```

It deletes every other session row for the user (keeping the calling one) and revokes the
user's remember tokens, so a lost device cannot renew its login.

### Remember me

The login form has a "keep me signed in" checkbox. It issues a separate, longer lived cookie
instead of extending the session:

- Cookie value is `selector:validator`. Only the selector is stored in clear; the validator is
  stored as a sha256, so a database leak cannot be replayed as a cookie.
- Every use rotates the token and drops the old row, so replaying a stolen cookie fails.
- A mismatched validator deletes the row, treating it as a stolen cookie.
- When the session is gone but the remember cookie is valid, the middleware recreates the
  session and rotates the cookie, so the user stays signed in.
- `REMEMBER_TTL` (30 days) and `REMEMBER_COOKIE` configure the cookie, and logout revokes the
  row and clears it. `remember_tokens.prune` runs hourly.

### Refresh tokens

Login and registration return two tokens: a short lived JWT (`expires_in`, 15 minutes by
default) and an opaque refresh token (`refresh_expires_in`, 30 days).

```bash
curl -X POST localhost:3000/api/auth/refresh \
  -H "content-type: application/json" \
  -d '{"refresh_token":"<token>"}'
```

- Only the sha256 of the refresh token is stored in `refresh_tokens`, so a database dump
  cannot be replayed against the API.
- Every refresh **rotates**: the old token is revoked and a new pair is returned. Reusing a
  rotated token is treated as a leak and revokes every refresh token for that user.
- Access tokens carry a unique `jti`, so a refresh never returns the same string twice.
- `POST /api/auth/logout` revokes the token in the body, or every token with `{"all": true}`.
- `REFRESH_TTL` sets the refresh lifetime, `APP_JWT_TTL` the access lifetime. Expired and
  revoked rows are pruned hourly by the `refresh_tokens.prune` scheduled task.
- Refresh tokens live in the database, so `POST /api/auth/refresh` needs the `database`
  driver (the default everywhere).

**Passwords.** `hashPassword` uses PBKDF2-HMAC-SHA256 (120k iterations, per-password salt).
`verifyPassword` still accepts the previous sha256 hex format and `needsRehash()` upgrades it
on the next login. `password_hash` is never serialized into a response.

**Config.** `APP_JWT_SECRET` (production refuses to boot on the development default),
`APP_JWT_ISSUER`, `APP_JWT_TTL` (seconds).

## Authorization

Abilities live in one place (`app/Auth/abilities.ts`) and receive the current user plus any
subject you pass:

```ts
// app/Auth/abilities.ts
gate.define("admin", (user) => user.role === "admin");
gate.define("upload.delete", (user, upload) => isOwner(user, upload) || user.role === "admin");
```

```ts
// app/Http/Controllers/UploadController.ts
destroy = async (c: AppContext) => {
  const row = await this.#load(c);
  await this.authorize(c, "upload.delete", row); // 401 when logged out, 403 when denied
  await this.container.storage.delete(row.path);
  // ...
};
```

- Pass any subject (a row, a model, an id) and check it inside the ability.
- `gate.before(fn)` runs before every ability; return `true` or `false` to short-circuit,
  `undefined` to fall through. Handy for a superadmin.
- An unregistered ability throws `UnknownAbilityError`, so typos fail loudly instead of
  quietly denying.
- Denials answer `403` with `{ error: { message, details: { ability } } }`, so the client
  knows which rule blocked it.
- Abilities can be async (`() => Promise<boolean>`).
- Public registration always creates a `user`; roles come from seeders or admins, never from
  the signup payload.

Shipped abilities: `admin`, `upload.view`, `upload.delete`.

## Sessions

The cookie carries only an opaque id; the data lives in a store.

```ts
const session = c.get("session");      // set by the middleware on every request

session.set("user_id", user.id);
session.get<number>("user_id");
session.flash("status", "Saved");      // survives exactly one request
session.regenerate();                  // after login (session fixation)
session.invalidate();                  // logout
```

| Driver | Runtime | Notes |
| --- | --- | --- |
| `database` (default) | Bun + Workers | `sessions` table, works on `bun:sqlite` and D1 |
| `memory` | Bun + Workers | process-local, tests and development only |
| `file` | Bun | `storage/framework/sessions`, expiry stored inside the file |
| `cache` | Bun + Workers | Redis, KV, or memcached through the `CacheStore` contract |

Cache adapters ship with no extra dependencies:

- `kvCacheStore(env.SESSIONS)` for Cloudflare KV
- `upstashCacheStore({ url, token })` for Upstash REST (fetch based, works on Workers)
- `bunRedisCacheStore(new Bun.RedisClient(url))` for Redis on Bun
- memcached: wrap your client in `CacheStore` (`get`, `set` with TTL, `delete`)

```bash
# Bun + Redis, no dependency needed
SESSION_DRIVER=cache SESSION_REDIS_URL=redis://localhost:6379 bun run dev
```

A custom backend only needs the three `SessionStore` methods (`read`, `write`, `delete`) and
is injected as `container.sessionStore`.

Cookie flags: `HttpOnly`, `SameSite=Lax`, `Secure` in production. The id rotates on login and
logout invalidates it. A request that carries no session never touches the store.

### Sliding expiration

`SESSION_SLIDING=1` (default) renews an existing session on every request, so an active user
is never logged out mid work, while `SESSION_TTL` bounds the idle time. For a two day idle
window:

```bash
SESSION_TTL=172800     # 2 days
SESSION_SLIDING=1      # refresh the expiry and cookie on each request
```

Laravel behaves the same way by default. Set `SESSION_SLIDING=0` when you want a fixed
lifetime measured from the last write (useful to cap absolute session age). A session is only
touched when the browser actually sent a session cookie, so public traffic stays read only.

## Models

A model is an instance of `BaseModel` (a small ActiveRecord implementation):

```ts
import { User, type UserRow } from "../app/Models/User";

const user = await User.create({ name: "Budi", email: "budi@example.com" });
const found = await User.find(user.id);
const admins = await User.where("role", "admin");
const page = await User.paginate(2, 15);
const total = await User.count();

await User.update(user.id, { role: "admin" });
await User.delete(user.id);
```

Adding a model:

```ts
import { BaseModel } from "./BaseModel";

export class CommentModel extends BaseModel {
  readonly table = "comments";
  readonly fillable = ["post_id", "body"]; // columns allowed for mass assignment
}

export const Comment = new CommentModel();
```

What `BaseModel` handles:

- `fillable` prevents mass assignment (`is_admin` is ignored, `id` cannot be overwritten).
- `created_at` / `updated_at` are managed automatically (ISO strings).
- Column names are validated, preventing identifier injection.
- `paginate()` returns `{ data, total, page, perPage, lastPage }`.

## Database & migrations

The application only depends on the `DatabaseDriver` contract
(`@horrra/core/Database/types`):

| Runtime | Driver |
| --- | --- |
| Bun dev / CLI / tests | `BunSqliteDriver` (`bun:sqlite`) |
| Cloudflare Workers | `D1Driver` (Cloudflare D1, SQLite) |

### Raw queries

```ts
import { Database } from "@horrra/core/Database/Database";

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

Through a model:

```ts
const rows = await User.raw("SELECT COUNT(*) AS total FROM users");
const users = await User.withPostCounts(); // JOIN users → posts
```

### Transactions

D1 has no interactive transactions, so a portable transaction has to be a batch
of statements. Horrra makes that the only form, which means the same code is atomic on
`bun:sqlite` (`BEGIN` / `COMMIT` / `ROLLBACK`) and on D1 (`batch()`):

```ts
const results = await Database.transaction((tx) => {
  tx.execute("UPDATE accounts SET balance = balance - ? WHERE id = ?", [100, 1]);
  tx.execute("UPDATE accounts SET balance = balance + ? WHERE id = ?", [100, 2]);
});
// results: DriverResult[], one per queued statement, in order
```

Rules that keep it portable:

- The callback only queues work with `tx.execute(sql, params)` (`tx.run` is an alias).
  Results arrive after the batch runs, so nothing is awaited inside the callback.
- Reading inside the callback is rejected: `tx.query()`, `Database.raw()`,
  `Database.execute()`, `Database.first()`, and model helpers all throw a
  `TransactionError` while a transaction is open. Read before or after it.
- One failing statement rolls the whole batch back on both runtimes.
- Transactions do not nest.

### Migrations

Migrations are TypeScript modules so they stay portable to Workers (no filesystem
access). Write them with the Schema builder (recommended) or raw SQL; `up` and `down`
accept either:

```ts
// database/migrations/0004_create_comments.ts
import type { Migration } from "@horrra/core/Database/Migrator";

export const migration: Migration = {
  name: "0004_create_comments",
  up: (schema) => {
    schema.create("comments", (table) => {
      table.id();
      table.foreignId("post_id").references("posts").onDelete("cascade");
      table.text("body");
      table.timestamps();
      table.index("post_id");
    });
  },
  down: (schema) => {
    schema.drop("comments");
  },
};
```

The equivalent raw SQL is still supported:

```ts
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

Schema builder API:

| Blueprint method | SQL output |
| --- | --- |
| `table.id()` | `INTEGER PRIMARY KEY AUTOINCREMENT` |
| `table.string("name", 120)` | `VARCHAR(120) NOT NULL` |
| `table.text/integer/boolean/float/date/datetime/json/uuid/blob` | the matching SQLite type |
| `table.foreignId("user_id").references("users").onDelete("cascade")` | `FOREIGN KEY` |
| `table.timestamps()` | `created_at`, `updated_at` (nullable) |
| `.nullable()`, `.default(value)`, `.unique()`, `.index()` | modifier kolom |
| `table.unique(["a", "b"])`, `table.index("a")` | index tabel |
| `schema.table("users", t => t.string("bio").nullable())` | `ALTER TABLE ... ADD COLUMN` |
| `schema.drop("users")`, `schema.rename("a", "b")` | DDL drop/rename |
| `schema.raw("UPDATE ...")` | SQL manual |

No manual registration: `database/migrations/index.ts` is generated from the file names
(ascending order), so `0004_create_comments.ts` is picked up automatically. Run:

```bash
bun run build:migrations   # regenerate the registry (also runs inside `bun run build`)
```

Migration commands follow Laravel's batch semantics:

```bash
bun run migrate                     # apply pending → new batch
bun run migrate:status              # applied batches + pending
bun run migrate:rollback            # roll back the whole last batch
bun run migrate:rollback --step=2   # roll back the last 2 migrations
bun run migrate:refresh             # rollback all + migrate again
bun run migrate:reset               # rollback all, keep schema empty
bun run db:fresh                    # alias of migrate:refresh
```

Each `migrate` call records `batch` in the `migrations` table, exactly like Laravel's
`migrations` table. Databases created by older Horrra versions are upgraded
automatically (`ALTER TABLE migrations ADD COLUMN batch`).

## Seeders

Seeders are classes under `database/seeders/`, mirroring Laravel's `Seeder`:

```ts
import { Seeder } from "./Seeder";
import { User } from "../../app/Models/User";

export class AdminSeeder extends Seeder {
  readonly name = "AdminSeeder";

  async run(): Promise<void> {
    if (await User.exists("admin@example.com")) return;
    await User.create({ name: "Admin", email: "admin@example.com", role: "admin" });
  }
}
```

Register it in `database/seeders/index.ts`, then:

```bash
bun run seed                      # DatabaseSeeder
bun run seed --class=UserSeeder   # one seeder only
bun run seed --class=PostSeeder
```

Seeders are written to be idempotent, so running them twice never duplicates rows.
`DatabaseSeeder` calls `UserSeeder` then `PostSeeder`.

## Views (Blade-like)

Templates use [Eta](https://eta.js.org) with Blade-like syntax:

```eta
<% layout("layouts/app.eta", { title: "Users" }) %>

<h1>Users</h1>
<% if (it.users.length === 0) { %>
  <p>No users yet.</p>
<% } else { %>
  <ul>
    <% it.users.forEach((user) => { %>
      <li><%= user.email %></li>
    <% }); %>
  </ul>
<% } %>
```

| Eta | Blade | Notes |
| --- | --- | --- |
| `<%= value %>` | `{{ $value }}` | HTML-escaped (XSS-safe) |
| `<%~ value %>` | `{!! $value !!}` | raw output |
| `<% code %>` | `@php ... @endphp` | execute JavaScript |
| `layout("layouts/app.eta")` | `@extends` | layout |
| `include("partials/nav.eta", it)` | `@include` | partial |

Render from a controller:

```ts
return c.html(this.render("users/index.eta", { title: "Users", users }));
```

> **Why precompile?** By default Eta compiles templates at runtime with
> `new Function()`, and Cloudflare Workers forbids dynamic code generation
> (`EvalError: Code generation from strings disallowed`). `bun run build:views`
> turns every `.eta` file into a plain JavaScript function in
> `resources/views/generated/templates.ts` (committed so IDEs and `tsc` work out of
> the box). Re-run it whenever you add or change a view.

## Uploads

```bash
curl -X POST localhost:3000/api/uploads \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@photo.png"
```

- The type comes from magic bytes (PNG, JPEG, GIF, WebP, PDF), never from the client header
  or the extension. SVG and HTML are rejected on purpose because they can execute in a browser.
- Limits: `UPLOAD_MAX_BYTES` (5 MB default) and `UPLOAD_ALLOWED=image,pdf`. Oversize returns
  413, a disallowed kind returns 415, and an unrecognised file returns 422.
- Stored names are random with a `YYYY/MM` prefix; the original name is metadata only.
  Downloads send `x-content-type-options: nosniff` and a `content-disposition` filename.
- Rows are scoped to the owner (admins may read any file) and land in the `uploads` table.

| Driver | Runtime | Notes |
| --- | --- | --- |
| `LocalStorageDriver` | Bun | `UPLOAD_DIR` (default `storage/app`) |
| `R2StorageDriver` | Workers | R2 binding `UPLOADS` |
| `MemoryStorageDriver` | both | tests, and the worker fallback when the binding is missing |

A custom backend implements `StorageDriver` (`put`, `get`, `delete`, `exists`) and is passed
as `container.storage`.

## Cache

One store contract (`get`, `set` with TTL, `delete`) behind a small facade:

```ts
import { Cache } from "@horrra/core/Cache/Cache";

await Cache.put("user:1", user, 60);
const cached = await Cache.get<UserRow>("user:1"); // arbitrary types are fine here

const stats = await Cache.remember("home.stats", 30, async () => loadStats());
await Cache.increment("visits:home");
await Cache.forget("user:1");
```

- Values are stored as JSON, so objects, arrays, numbers, and booleans round-trip.
- `remember` computes once per TTL; a `null` result is not cached, so the next call tries again.
- `increment` is read-modify-write, which is fine for a single instance. For exact counters
  across instances use your backend's `INCR` or a database table.
- Keys are validated (`A-Z a-z 0-9 : _ . -`, up to 200 chars) before reaching the driver.

Drivers (all share the `CacheStore` contract):

| Driver | Runtime | Notes |
| --- | --- | --- |
| `MemoryCacheStore` (default) | both | per process, TTL enforced on read |
| `bunRedisCacheStore` | Bun | `Bun.RedisClient`, no dependency; enabled by `CACHE_REDIS_URL` |
| `kvCacheStore` | Workers | KV binding `CACHE` |
| `upstashCacheStore` | Workers | Upstash REST over fetch |

The same stores also back the session `cache` driver and can back a rate limit store. The
home page uses `Cache.remember("home.stats", 30, ...)` as a working example.

## Rate limiting

A fixed-window limiter that works on both runtimes. Login/register are limited per IP and
uploads per user out of the box; both use the same middleware:

```ts
import { rateLimit, userOrIpKey } from "@horrra/core/Http/Middleware/rateLimit";

const authLimit = rateLimit(container, { scope: "auth" });          // per IP
app.post("/api/auth/login", authLimit, auth.login);

const uploadLimit = rateLimit(container, { scope: "uploads", key: userOrIpKey, max: 30 });
app.post("/api/uploads", jwt, uploadLimit, uploads.store);
```

- `scope` keeps counters separate, so a login burst never blocks uploads.
- The default key is the client IP (`cf-connecting-ip`, then `x-forwarded-for`, then
  `x-real-ip`); pass `key` to count per user, per API token, or anything else.
- Responses always carry `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and
  `X-RateLimit-Reset`. When the limit is exceeded: 429 with `Retry-After` and
  `{ error: { code: "rate_limited", retry_after } }`.
- `RATE_LIMIT_WINDOW` (60 seconds) is shared by every scope. Each scope has its own ceiling:
  `RATE_LIMIT_AUTH` (10, register and login), `RATE_LIMIT_REFRESH` (30), and
  `RATE_LIMIT_UPLOAD` (30). `RATE_LIMIT_MAX` (60) remains the fallback for custom scopes, and
  `max` / `windowSeconds` still override per route.
- A failing store fails open: the request continues and the error is logged, so a broken
  cache cannot take the API down.

Stores follow the same pattern as sessions:

| Driver | Runtime | Notes |
| --- | --- | --- |
| `database` (default) | Bun + Workers | `rate_limits` table, one atomic UPSERT per hit |
| `memory` | both | tests/dev, per process |

A cache-backed store only needs `hit(key, windowSeconds)`; with Redis or KV, implement it
with `INCR` plus `EXPIRE` and pass it as `container.rateLimitStore`.

## Queues & jobs

Dispatch jobs from anywhere:

```ts
import { Queue } from "@horrra/core/Queue/Queue";

await Queue.dispatch("send-welcome-email", { email, name, userId });
```

Add a job with a single entry in `app/Queue/Jobs/index.ts`:

```ts
export const jobs: Record<string, JobHandler> = {
  "my-job": async (payload) => {
    // asynchronous work goes here
  },
};
```

Drivers:

| Runtime | Driver | Behavior |
| --- | --- | --- |
| Bun dev / tests | `MemoryQueueDriver` | processed every 100ms; `drain()` for deterministic tests |
| Cloudflare | `CloudflareQueueDriver` | producer `send()`, consumer `queue()` |

The consumer (`app/Queue/Consumer.ts`) calls `ack()` on success and `retry()` while attempts
remain. When the last attempt fails, the job is written to `failed_jobs` and the message is
acked so it stops looping:

```bash
bun run queue:failed                # list failed jobs
bun run queue:retry --id=3          # retry one
bun run queue:retry --all           # retry everything
bun run queue:forget --id=3         # delete one row
bun run queue:flush                 # delete all rows
```

- `QUEUE_MAX_ATTEMPTS` (default 3) and `QUEUE_BACKOFF` (default 5 seconds, multiplied by the
  attempt number) control retries. The memory driver honours both; on Cloudflare the platform
  decides when to deliver again, and the consumer records the failure on the final attempt.
- Retry runs the job through the same registry, so a success deletes the row and a failure
  increments `attempts` and stores the new error.
- `failed_jobs` keeps `uuid`, `job`, `payload`, `error`, `attempts`, and `failed_at`.

```bash
curl -X POST localhost:3000/api/jobs/welcome-email \
  -H "content-type: application/json" \
  -H "Authorization: Bearer dev-secret-token" \
  -d '{"email":"budi@example.com","name":"Budi"}'

curl -H "Authorization: Bearer dev-secret-token" localhost:3000/api/jobs
```

## Scheduled tasks

Cron runs on Cloudflare Triggers, and the same registry can be executed from the CLI.

```ts
// app/Scheduler/tasks.ts
export function defaultTasks(): ScheduledTask[] {
  return [
    { name: "sessions.prune", cron: "0 * * * *", run: async () => { /* ... */ } },
    { name: "refresh_tokens.prune", cron: "0 * * * *", run: async () => { /* ... */ } },
    { name: "remember_tokens.prune", cron: "0 * * * *", run: async () => { /* ... */ } },
    { name: "rate_limits.prune", cron: "*/15 * * * *", run: async () => { /* ... */ } },
  ];
}
```

```toml
# wrangler.toml: must match the cron strings above
[triggers]
crons = ["0 * * * *", "*/15 * * * *"]
```

- `src/worker.ts` exports `scheduled(controller, env, ctx)`. Cloudflare passes the configured expression in `controller.cron`, and only the tasks registered for that expression run.
- Horrra does not parse cron itself: the runtime already decided when to fire, so the task list only has to reuse the same strings.
- **No double runs.** Every task takes a lock in `scheduler_locks` before running, so two isolates that fire the same cron cannot execute it twice. An expired lock can be taken over, which covers a worker that died mid task. Mark a task with `overlap: true` if concurrent runs are fine.
- Failures are isolated and reported: one failing task does not stop the rest, and the result lists `ok`, `skipped`, `durationMs`, and `error` per task. A failing task still releases its lock.
- `bun run schedule` (or `horrra schedule`) runs the registry now, all tasks by default:
  `bun run schedule --cron="0 * * * *"`. `wrangler dev` does not fire cron triggers, so use this locally.
- Add your own task by registering it in `app/Scheduler/tasks.ts`; the only contract is `{ name, cron, run() }`.

## Mail and notifications

`Mail` hides the transport behind a driver, and templates are plain Eta:

```ts
import { Mail } from "@horrra/core/Mail/Mail";

await Mail.send({ to: "budi@example.com", subject: "Hello", text: "Body" });

await Mail.sendTemplate("emails/welcome.eta", {
  to: "budi@example.com",
  subject: "Welcome",
  data: { name: "Budi", email: "budi@example.com" },
});
```

| Driver | Runtime | Notes |
| --- | --- | --- |
| `log` (default) | both | prints the message, sends nothing; safe for development |
| `resend` | both | HTTP API over fetch, enabled by `MAIL_DRIVER=resend` plus `RESEND_API_KEY` |
| `memory` | tests | keeps the messages so assertions can inspect them |

`MAIL_FROM` sets the sender. `sendTemplate` renders `resources/views/emails/*.eta`, and memory
limits on Workers mean templates are precompiled like every other view.

Notifications pick their own channels and reuse the same mailer:

```ts
import { WelcomeNotification } from "../app/Notifications/WelcomeNotification";
import { notifier } from "../app/Notifications/Notifier";

await notifier.send(user, new WelcomeNotification());
```

```ts
export class WelcomeNotification extends Notification {
  via() { return ["mail", "database"] as const; }
  toMail(notifiable: Notifiable): MailMessage { /* ... */ }
  toDatabase(): Record<string, unknown> { return { message: "Welcome aboard" }; }
}
```

- `mail` sends through `Mail`, `database` writes a row to the `notifications` table.
- `GET /api/notifications` returns the caller's notifications (`?unread=1` filters), and
  `POST /api/notifications/:id/read` marks one as read. Rows belong to the user, so another
  account gets a 404.
- The seeded queue job `send-welcome-email` now renders `emails/welcome.eta` and sends it
  through `Mail` instead of logging.

## Encryption, localization, and logging

### Encryption

`Crypt` wraps AES-256-GCM with a key derived from `APP_KEY`, so it works on Bun and Workers:

```ts
import { Crypt } from "@horrra/core/Support/Crypt";

const token = await Crypt.encrypt({ userId: 7 });
const data = await Crypt.decrypt<{ userId: number }>(token);
```

- Payload format is `v1.<iv>.<ciphertext>` with a fresh IV per call.
- Tampering, a wrong key, or a changed AAD (`{ context: "user:7" }`) throws `CryptError`
  instead of returning garbage.
- Production refuses to boot while `APP_KEY` is still the development default.

### Localization

```ts
import { Lang, registerCatalogs, t } from "@horrra/core/Support/lang";
import { catalogs } from "../app/Lang";

// createApp already does this, shown here for scripts and one-off tooling.
registerCatalogs(catalogs);

t("app.welcome", { app: "Horrra" });   // "Welcome to Horrra" (default locale)

Lang.use("id", "en");
t("app.welcome", { app: "Horrra" });   // "Selamat datang di Horrra"
```

- The engine lives in the framework, the strings are yours: `app/Lang/index.ts` exports the
  catalogs and `createApp` registers them, so editing a translation never touches the
  package.
- Catalogs live in `app/Lang/{en,id}.ts` as flat key/value maps with `:param` placeholders.
- A missing key falls back to `APP_FALLBACK_LOCALE`, then to the key itself, so a typo is
  visible instead of blank.
- `APP_LOCALE` and `APP_FALLBACK_LOCALE` pick the defaults, and every view receives `it.t`.

### Logging

```ts
import { Log } from "@horrra/core/Support/logger";

Log.info("user login", { userId: 7 });
Log.error("payment failed", { orderId: 12 });
```

| Channel | Use |
| --- | --- |
| `console` (default) | human readable lines, `LOG_CHANNEL=console` |
| `json` | one JSON object per line for collectors, `LOG_CHANNEL=json` |
| `memory` | tests, keeps entries for assertions |

The request logger, session save failures, queue retries, failed job recording, scheduler
failures, and the log mail driver all report through this facade.

## Testing

Tests use in-memory SQLite, an in-memory queue, and memory storage, with no server needed
(through `app.request()`). They are fast and never touch the filesystem.

A fresh project ships the same starting point Laravel gives you: `tests/example.test.ts`
(one unit check plus two feature checks) and `tests/helpers.ts` (the equivalent of
`TestCase`, which boots the app for you). Delete the example once your own tests exist.
The framework suite in this repository covers everything the starter ships; it is not copied
into new apps, so `bun test` in your project only runs your tests.

Factories keep tests short. Each helper returns a fresh instance, so `state()` and `count()`
never leak between tests:

```ts
import { posts, uploads, users } from "../../database/factories";

const author = await users().createOne();                    // random name + email
const admin = await users().admin().createOne();             // role: admin
const withPassword = await users().withPassword().createOne(); // PBKDF2 "password"

const draft = await posts().forUser(author).draft().createOne();
const seeded = await posts().forUser(author).count(3).create();
const file = await uploads().forUser(author).pdf().createOne();
```

`make()` builds the attributes without touching the database, `createOne()` inserts one row,
and `create()` inserts `count` rows (default 1). Definitions may be async, which is how
`withPassword()` hashes the password. Add a factory by extending `Factory` in
`database/factories` and exporting a helper from its `index.ts`.

```ts
import { beforeAll, expect, test } from "bun:test";
import { createTestContext, jsonRequest, type TestContext } from "../helpers";

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});

test("creates a user", async () => {
  const res = await ctx.app.request("/api/users", {
    method: "POST",
    ...jsonRequest({ name: "Budi", email: "budi@example.com" }, ctx.authHeaders),
  });

  expect(res.status).toBe(201);
  expect(ctx.queue.size).toBe(1); // welcome email job was queued
});
```

```bash
bun test                      # your tests (an example or two in a new project)
bun test tests/http           # a folder (works in this repository)
bun run test:watch
```

Current coverage spans web/HTML routes, 401/403/404/413/415/422/429 responses, user CRUD,
posts with relations, raw JOIN queries, models (CRUD, pagination, fillable, relations,
factories), Schema builder, migrator (batches, rollback by step, legacy upgrade), seeders,
transactions (commit, rollback, D1 batch), queues (dispatch, drain, retry, failed jobs),
sessions (database, memory, file, cache stores plus cookies), JWT and password hashing,
gates, CSRF, uploads (local, R2, memory drivers), cache adapters, rate limiting, mail and
notifications, the scheduler and CLI tasks, and the generators/scaffolder.

## Deploying to Cloudflare

```bash
# 1. log in
bunx wrangler login

# 2. create the D1 database, then copy database_id into wrangler.toml
bunx wrangler d1 create horrra

# 3. create the queue
bunx wrangler queues create horrra-default

# 4. create the R2 bucket used by the upload driver
bunx wrangler r2 bucket create horrra-uploads

# 5. production secrets (never ship the defaults from wrangler.toml)
bunx wrangler secret put APP_API_TOKEN
bunx wrangler secret put APP_JWT_SECRET   # production refuses to boot without a real value
bunx wrangler secret put RESEND_API_KEY   # only when MAIL_DRIVER=resend
bunx wrangler secret put APP_KEY          # encryption key, production refuses the default

# 6. deploy
bun run deploy
```

Notes:

- `APP_AUTO_MIGRATE=1` applies migrations when the first isolate boots. It is safe to
  repeat (duplicate migration inserts are ignored). For stricter production setups, set
  `APP_AUTO_MIGRATE=0` and run migrations once from CI or a deploy step.
- `bun run preview` (`wrangler dev --local`) simulates D1, Queues, and R2 locally, but it does
  not fire cron triggers; use `bun run schedule` to exercise them.
- Cron triggers deploy with the worker (`[triggers] crons` in `wrangler.toml`).
- Sessions use D1 by default. Add a KV binding named `SESSIONS` and set
  `SESSION_DRIVER=cache` to keep session reads off D1.
- Self-hosting on a VPS? Use `bun run start`.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `APP_NAME` | `Horrra` | App name used in templates |
| `APP_ENV` | `development` | `development` / `production` / `test` |
| `APP_DEBUG` | `true` in dev | Include stack traces in error responses |
| `APP_API_TOKEN` | `dev-secret-token` | Bearer token for the auth middleware; production refuses the default |
| `APP_AUTO_MIGRATE` | `true` outside prod | Apply migrations automatically on boot |
| `APP_QUEUE_NAME` | `horrra-default` | Queue name (informational) |
| `PORT` | `3000` | Bun server port |
| `DB_FILE` | `storage/database.sqlite` | Local SQLite file |
| `APP_JWT_SECRET` | dev default | HMAC secret for JWT; production refuses the default |
| `APP_JWT_ISSUER` | `horrra` | `iss` claim written and verified |
| `APP_JWT_TTL` | `900` | Access token lifetime in seconds |
| `REFRESH_TTL` | `2592000` | Refresh token lifetime in seconds (30 days) |
| `SESSION_DRIVER` | `database` | `database` / `memory` / `file` / `cache` |
| `SESSION_COOKIE` | `horrra_session` | Cookie name |
| `SESSION_TTL` | `172800` | Session lifetime in seconds (2 days) |
| `SESSION_SLIDING` | `true` | Renew the expiry and cookie on each request |
| `REMEMBER_COOKIE` | `horrra_remember` | Remember me cookie name |
| `REMEMBER_TTL` | `2592000` | Remember me lifetime in seconds (30 days) |
| `SESSION_LOTTERY` | `2/100` | Chance per request of pruning expired sessions |
| `SESSION_FILES` | `storage/framework/sessions` | Directory for the `file` driver |
| `SESSION_REDIS_URL` | unset | Redis URL when `SESSION_DRIVER=cache` on Bun |
| `UPLOAD_DIR` | `storage/app` | Root directory of the local storage driver |
| `UPLOAD_MAX_BYTES` | `5242880` | Maximum upload size (5 MB) |
| `UPLOAD_ALLOWED` | `image,pdf` | Accepted upload kinds |
| `CACHE_PREFIX` | `horrra:cache:` | Key prefix for Redis, KV, and Upstash |
| `CACHE_REDIS_URL` | unset | Enables the Redis cache driver on Bun |
| `MAIL_DRIVER` | `log` | `log` or `resend` |
| `MAIL_FROM` | `no-reply@horrra.local` | Sender address |
| `RESEND_API_KEY` | unset | Required when `MAIL_DRIVER=resend` |
| `QUEUE_MAX_ATTEMPTS` | `3` | Attempts before a job lands in `failed_jobs` |
| `QUEUE_BACKOFF` | `5` | Base delay in seconds between attempts |
| `APP_KEY` | dev default | AES-256-GCM key; production refuses the default |
| `APP_LOCALE` | `en` | Active translation locale |
| `APP_FALLBACK_LOCALE` | `en` | Locale used when a key is missing |
| `LOG_CHANNEL` | `console` | `console` or `json` |
| `RATE_LIMIT_MAX` | `60` | Fallback ceiling for custom scopes |
| `RATE_LIMIT_AUTH` | `10` | Register and login ceiling per window |
| `RATE_LIMIT_REFRESH` | `30` | Refresh endpoint ceiling per window |
| `RATE_LIMIT_UPLOAD` | `30` | Upload ceiling per window |
| `RATE_LIMIT_WINDOW` | `60` | Window length in seconds |
| `CORS_ORIGINS` | `*` | Comma separated allow list of origins |
| `CORS_CREDENTIALS` | `false` | Send credentials; needs explicit origins |
| `CORS_MAX_AGE` | `600` | Preflight cache in seconds |
| `SECURITY_HEADERS` | `true` | nosniff, frame deny, referrer policy, CSP, HSTS |
| `MAX_BODY_BYTES` | `1048576` | Largest accepted JSON or form body |
| `SCHEDULER_LOCK_TTL` | `300` | Seconds a scheduled task may hold its lock |

Bun loads `.env` automatically. On Workers, use `[vars]` in `wrangler.toml` or
`wrangler secret` for sensitive values.

## Laravel → Horrra mapping

| Laravel | Horrra |
| --- | --- |
| `composer create-project laravel/laravel my-app` | `bun create perogeremmer/horrra my-app` |
| `routes/web.php` | `routes/web.ts` |
| `routes/api.php` | `routes/api.ts` |
| `app/Http/Middleware` | `@horrra/core/Http/Middleware` (registered by `app/Kernel.ts`) |
| `app/Http/Controllers` | `app/Http/Controllers/` |
| `app/Models/User.php` | `app/Models/User.ts` |
| `DB::table(...)` | `Database.raw(...)` |
| `DB::transaction(fn)` | `Database.transaction((tx) => tx.execute(...))` |
| `Schema::create(...)` | `schema.create(...)` (Schema builder) |
| `php artisan migrate` | `horrra migrate` |
| `php artisan migrate:rollback` | `horrra migrate:rollback` (last batch) |
| `php artisan migrate:refresh` | `horrra migrate:refresh` |
| `php artisan db:seed` | `horrra seed` |
| `php artisan db:seed --class=X` | `horrra seed --class=X` |
| `DatabaseSeeder` | `database/seeders/DatabaseSeeder.ts` |
| `resources/views/*.blade.php` | `resources/views/*.eta` |
| `Queue::push(...)` | `Queue.dispatch(...)` |
| `Auth::attempt($credentials)` | `horrra`'s `/api/auth/login` + `signJwt` |
| `session()->put(...)` | `c.get("session").set(...)` |
| `Storage::put(...)` | `storage.put(...)` via `StorageDriver` |
| `RateLimiter::for(...)` | `rateLimit(container, { scope, max })` |
| `route('users.show', ['id' => 1])` | `route("api.users.show", { id: 1 })` |
| `$user->posts` | `User.posts(user.id).get()` |
| `Cache::remember('stats', 30, fn)` | `Cache.remember("stats", 30, fn)` |
| `@csrf` | `csrfToken(c)` plus `csrfProtection()` |
| `redirect()->route('users.index')` | `redirectRoute(c, "users.index")` |
| `back()->with('status', '...')` | `redirectWith(c, "/", { status: "..." })` |
| `User::factory()->create()` | `await users().createOne()` |
| `Mail::to($user)->send(new Welcome())` | `Mail.send(...)` or `notifier.send(user, notification)` |
| `$user->notify(new Welcome())` | `notifier.send(user, new WelcomeNotification())` |
| `php artisan queue:failed` | `bun run queue:failed` |
| `php artisan queue:retry all` | `bun run queue:retry --all` |
| `Crypt::encrypt($value)` | `Crypt.encrypt(value)` |
| `__('auth.failed')` | `t("auth.failed")` |
| `Log::info('msg', [...])` | `Log.info("msg", { ... })` |
| `Gate::define('admin', fn)` | `gate.define("admin", fn)` |
| `$request->validated()` | `await formRequest(schema).validate(c)` |
| `$this->authorize('update', $post)` | `await this.authorize(c, "upload.delete", row)` |
| `$schedule->command(...)` | `Scheduler.register({ name, cron, run })` |
| `php artisan serve` | `horrra serve` |
| `php artisan test` | `horrra test` |

`bun run <script>` is equivalent to every `horrra` command above when you prefer not to
link the CLI.

## Laravel parity

A per-feature inventory of Laravel basics (foundation, auth, data, views, async, tooling)
lives in [docs/laravel-parity.md](docs/laravel-parity.md).

Current tally: **45 yes, 8 partial, 19 no**. What is left are scale features rather than
fundamentals, and every gap worth doing is tracked in the [roadmap](#roadmap).

## Roadmap

- [x] Web/API routing, middleware, token auth
- [x] ActiveRecord-style models + raw queries
- [x] Migrations with batches: migrate/status/rollback --step/reset/refresh
- [x] Schema builder (`schema.create`, `schema.table`, indexes, foreign keys)
- [x] Auto-generated migration registry (`build:migrations`)
- [x] Seeder classes (`DatabaseSeeder`, `UserSeeder`, `PostSeeder`)
- [x] Queues (in-memory and Cloudflare Queues)
- [x] Eta templates with layouts and partials
- [x] HTTP/model/migration/seeder/queue/view tests
- [x] `horrra` CLI runners (`horrra run`, `horrra migrate`, `horrra seed`, ...)
- [x] `horrra make:*` generators (model, controller, migration, seeder)
- [x] Project creation through `bun create` (offline `bun run scaffold` helper)
- [x] Publish the core package to npm (`horrra@0.4.0`, provenance enabled; the first release
  needed a manual `npm stage approve` because npm defers 2FA)
- [x] `create-horrra` package (`bun create horrra my-app`); publish with the
  `create-horrra-v0.1.0` tag
- [x] JWT auth, PBKDF2 password hashing, and cookie sessions
- [x] File uploads (image + PDF) with local and R2 drivers
- [x] Rate limiting (fixed window, database and memory stores)
- [x] Portable `Database.transaction()` (D1 `batch`)
- [x] Cron Trigger (`scheduled()`) for scheduled jobs

### Hardening log

Shipped after the first review, each as its own pull request:

- [x] Configurable CORS, security headers, body limits, and a production guard for the API token
- [x] Health checks (`/api/health`, `/live`, `/ready`) with production redaction and 503 on failure
- [x] Rotating refresh tokens with hashed storage, reuse detection, and per-scope rate limits
- [x] Scheduler overlap locks in the database
- [x] Typed schema, typed models, and `schema:check` in CI

### Next up

From the same review, ordered by risk. Each line is one pull request.

- [ ] Workers smoke test in CI (`wrangler dev`, hit `/api/health` and an upload) so dual runtime support is proven, not assumed
- [ ] Guard the session `cache` driver against KV eventual consistency (or document it as unsuitable for sessions)
- [ ] Stream uploads instead of buffering the whole file in memory
- [ ] Query builder chaining plus eager loading to remove N+1 on relations
- [ ] Auth audit log (login, refresh, revoke) and metrics/tracing hooks
- [ ] Atomic `increment` for cache-backed rate limit stores

### Laravel parity backlog

Ordered by impact on real projects. Each line is a separate pull request.

- [x] 1. Authorization: gates and policies, `authorize()` in controllers
- [x] 2. Named routes, `route()` helper, `route:list`
- [x] 3. Validation layer: form requests with one error shape
- [x] 4. Model relationships (`hasMany`, `belongsTo`)
- [x] 5. Cache facade (`get`, `put`, `remember`) on the existing `CacheStore`
- [x] 6. CSRF tokens plus cookie and redirect helpers
- [x] 7. Model factories for tests
- [x] 8. Mail and notification drivers with templates
- [x] 9. Failed jobs, retry, and backoff
- [x] 10. Encryption (`Crypt`), localization, log channels

## Contributing

Pull requests and issues are welcome from anyone.

1. Fork the repo and create a branch: `git checkout -b feat/my-feature`
2. Make sure `bun run typecheck` and `bun test` pass.
3. Commit with a clear message and open a PR against `master`.

For larger changes, please open an issue first so the direction can be discussed.

## License

Horrra is released under the [MIT License](LICENSE).

Built on top of [Hono](https://hono.dev), [Eta](https://eta.js.org), and
[Cloudflare Workers](https://workers.cloudflare.com). Inspired by
[Laravel](https://laravel.com). Not affiliated with Laravel or Hono.
