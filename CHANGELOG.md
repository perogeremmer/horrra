# Changelog

Every entry is a released tag. Patch versions fix, minor versions add features (and may
change behaviour while the project is in 0.x), majors may break.

## 0.7.0

Session work and the upgrade path.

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
