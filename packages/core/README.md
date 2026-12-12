# @horrra/core (spike)

The Horrra framework runtime: the code an application should not own.

Today Horrra is a template. `bun create horrra my-app` copies the kernel, middleware, drivers,
and helpers into your repository, so `bun update` cannot touch them and every upgrade is a
merge. `@horrra/core` is the other model, Laravel's: the framework is a dependency, the app
owns only its own code.

## Status: spike, not published

This branch proves the packaging mechanics end to end. Only three modules have moved so far:

```
packages/core/app/Support/encoding.ts
packages/core/app/Support/hash.ts
packages/core/app/Support/HttpError.ts
```

The template now imports them as `@horrra/core/Support/...`, and `app/` no longer contains
them.

## How resolution works

`packages/core/package.json`:

```json
{ "name": "@horrra/core", "type": "module", "files": ["app"],
  "exports": { "./package.json": "./package.json", "./*": "./app/*.ts" } }
```

- In this repository, the root `package.json` has `"workspaces": ["packages/*"]` and depends
  on `@horrra/core`, so `bun install` links `node_modules/@horrra/core` to `packages/core`.
- In a scaffolded app, the same dependency installs the published tarball. Nothing else
  changes: `tsc --noEmit`, `bun run migrate`, `bun src/server.ts`, and `wrangler deploy` all
  resolve the package through the exports map.

## What was verified

On a project scaffolded from this checkout, with `packages/` deleted and `@horrra/core`
installed from a packed tarball:

| Check | Result |
| --- | --- |
| `bun install` | links the tarball, no duplicate copy |
| `bun run typecheck` | clean, `exports` resolves for TypeScript |
| `bun run migrate` | 11 migrations applied |
| `bun src/server.ts` | boots, `GET /api/health` 200, `GET /` 200 |
| `GET /login` | renders with a CSRF token produced by `@horrra/core/Support/encoding` |
| `bun build src/worker.ts` | bundles 145 modules with the package inlined |
| `wrangler deploy --dry-run` | bundles successfully |

## What the full move still needs

The framework is not dependency free yet. Each arrow points from a framework module to
something the application owns today, and each needs an inversion before that module can
leave the template:

| Framework module | Depends on | Fix |
| --- | --- | --- |
| `Support/lang.ts` | `app/Lang/{en,id}.ts` | the app registers its catalogs: `registerCatalogs({ en, id })` |
| `Support/config.ts`, `Support/fileType.ts` | `Storage/types.ts` | move the pure types into the package |
| `Support/UploadedFile.ts` | `Http/context.ts` | move the `AppContext` type, or use a structural upload context |
| `Database/SchemaCheck.ts` | `database/schema.ts` | take the schema map as an argument, the CLI already owns it |
| `Http/Middleware/{auth,jwt,webAuth,rememberMe}.ts` | `Models/User.ts` | auth model contract: the app registers `User` (like `config/auth.php`) |
| `Mail/factory.ts`, `Notifications/Notifier.ts` | app classes and views | driver registry plus app registered templates |
| `Auth/abilities.ts` | app policy | stays in the app |

The user model contract is the important one: middleware that hardcodes `User` cannot move.

## Slice plan

1. **Support**: types first, then the lang catalog registry, then `config`, `jwt`, `Crypt`,
   `logger`, `fileType`, `UploadedFile`.
2. **Database**: drivers, `Migrator`, `Transaction`, `Schema`, then `SchemaCheck` with the
   schema map injected.
3. **Http and Kernel**: router, requests, CSRF, cookies, redirect, middleware, `Container`,
   `Kernel`, which needs the auth model and catalog contracts from slice 1.
4. **Session, Storage, Cache, RateLimit**.
5. **Queue, Scheduler, Mail, Notifications**.
6. **Auth** last, once the model contract exists.
7. **Template slimming**: `app/` keeps only controllers, models, `abilities.ts`, lang
   catalogs, and notification classes. The scaffolders stop copying `packages/`.
8. **Versioning**: `@horrra/core` gets its own semver, the template pins a range, and
   `horrra upgrade` updates that range as part of `package.json` merging.

## Consequences to settle before this ships

- The template's `package.json` must depend on `@horrra/core: ^x.y.z`. `create-horrra` copies
  that file, so the range has to be correct at publish time.
- `bun run scaffold` from a local checkout copies the repository; with the framework in a
  package, that copy must not include `packages/` and must install `@horrra/core` from npm
  (or from a packed tarball while developing).
- A plain `bun create perogeremmer/horrra` (GitHub template, no `create-horrra`) still works,
  because `bun install` reads the dependency from `package.json`.
- `horrra upgrade` keeps working: framework fixes arrive through `bun update @horrra/core`,
  and the diff only covers app-owned files.
