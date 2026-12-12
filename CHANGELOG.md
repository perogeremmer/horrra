# Changelog

Every entry is a released tag. Patch versions fix, minor versions add features (and may
change behaviour while the project is in 0.x), majors may break.

## 0.10.0

### API-only starter

- New `api` variant: `bun create horrra my-app --api` (or the third prompt option) gives the
  framework plus auth and drops the HTML layer entirely: no `routes/web.ts`, no views, no
  `HomeController`, no `WebAuthController`, and no demo domain.
- `@horrra/core` 0.1.1: the 404 and error handlers fall back to JSON when no views are
  registered, so an API-only app answers `{"error": ...}` instead of crashing on a missing
  template.
- `build:views` tolerates a project without `resources/views`.

## 0.9.0

### Starter variants

- `create-horrra` (0.4.0) asks which starter to create when it runs in a terminal:
  `full` (framework, auth, and the demo domain) or `minimal` (framework + auth only).
  `--minimal`, `--full`, and `--variant=` skip the prompt, and non-interactive runs default
  to `full` so CI never blocks.
- Both variants come from one template. A minimal project deletes the demo files and strips
  the wiring between `@demo:start` / `@demo:end` markers in `routes/*`, `database/schema.ts`,
  the seeders, factories, `HomeController`, `User`, `scripts/seed.ts`, and the views. The
  migration and seeder registries are regenerated, and the view bundle is rebuilt after
  install.
- `.horrra.json` records `variant` and `excluded`, so `horrra upgrade` never adds the demo
  back and diffs a minimal project against a minimal view of the new template.

### Upgrade

- `excluded` paths and `variant` are preserved across upgrades.
- The generated registries (`database/*/index.ts`) and `resources/views/generated/` are no
  longer tracked: they are rebuilt, so an upgrade must not patch them.
- A `file:`, `link:`, or `workspace:` framework dependency is never replaced by a semver
  range during a `package.json` merge.

## 0.8.1

- `horrra upgrade` no longer deletes `.gitignore`. Scaffolders write that file because npm
  tarballs cannot ship it, so it is not part of the template; the planner now skips baseline
  entries the tracker no longer covers, and new manifests stop tracking it.
- `create-horrra` 0.3.1 ships `provenance.ts`. The 0.3.0 tarball omitted it, so every
  `bun create horrra` run failed with "Cannot find module './provenance'". A test now walks
  the shipped entry points and fails when one imports a file the package does not ship.
- `create-horrra` 0.3.2 stops tracking `.gitignore` in the provenance manifest.

## 0.8.0

Sessions, the upgrade path, and the framework as a dependency. `0.7.0` was prepared but
never published, so its work ships here.

### Framework extraction

- New `@horrra/core` 0.1.0: the runtime moved out of `app/` into a package. Support, Database
  (drivers, migrator, transaction, schema builder), Storage, Session, Cache, RateLimit, Views,
  Mail, Notifications, Queue, Http and its middleware, Container, Auth (Gate, refresh and
  remember tokens), `BaseModel`/relations, and the scheduler. `app/` now holds only
  application code.
- Three contracts are wired by the app in `app/Kernel.ts`: `useAuthModel(User)` for
  middleware, `registerCatalogs(catalogs)` for translations, and
  `registerTemplates(templates)` for views.
- `@horrra/core` is a plain dependency, so framework fixes arrive with
  `bun update @horrra/core` instead of a file merge. `horrra upgrade` now only diffs the files
  you own.
- Scaffolding from a local checkout copies `packages/core` and links it with
  `file:./packages/core`, so offline development works without publishing first. Published
  templates use the semver range.
- The `horrra` release workflow refuses to publish while its `@horrra/core` range does not
  resolve on npm.

### Sessions and upgrades

- **Sliding sessions**: `SESSION_SLIDING` (default on) renews the expiry and the cookie on
  every request. `SESSION_TTL` now defaults to two days, so an active user is not logged out
  mid-session.
- **Web guard**: `GET /login`, `POST /login`, `POST /logout`, `GET /dashboard`. Guests are
  redirected to `/login?next=...` with the intended path, failed logins are flashed back to
  the form, and forms use CSRF. `FormRequest` now reads form-encoded bodies, so HTML forms
  and the API share one validation path.
- **`next` hardening**: `safeRedirectPath` refuses absolute and protocol-relative targets
  instead of rewriting them.
- **Remember me**: `remember_tokens` table, `selector:validator` cookie with a hashed
  validator, rotation on every use, automatic session restoration, revocation on logout, and
  an hourly `remember_tokens.prune` task.
- **Session housekeeping**: `SESSION_LOTTERY` (default `2/100`) prunes expired sessions on
  the request path through `waitUntil` on Workers.
- **Logout other devices**: `POST /api/auth/sessions/logout-others` keeps the calling session
  and revokes the rest plus the user's remember tokens.
- **`horrra upgrade`**: three-way diff against a newer template using `.horrra.json`
  provenance, with a dry run by default, `.new` files for conflicts, `--force` with `.bak`
  backups, structural `package.json` merging, and env key reporting. See
  [UPGRADING.md](UPGRADING.md).
- `create-horrra` 0.2.0 writes `.horrra.json` when scaffolding.

## 0.6.0

Hardening and operability.

- Security headers and request body limits.
- `/api/health` and `/api/health/ready` with a per-subsystem report.
- Opaque rotating refresh tokens (`refresh_tokens` table).
- Scheduler locks so a task cannot overlap across processes.
- Typed schema: `database/schema.ts` is the single source of truth, with `bun run schema:check`
  detecting drift against the migrations.

## 0.5.0

Laravel parity backlog: abilities (`Gate`), named routes and `RouteRegistry`, `FormRequest`,
model relations, the `CacheStore` facade, CSRF/cookies/redirect helpers, factories and fakes,
mail and notifications, failed jobs, `Crypt`, `Lang`, and the logger.

## 0.4.0

Release preparation: publishable metadata, tag-triggered CI, and the Laravel parity
documentation.
