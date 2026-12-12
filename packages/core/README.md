# @horrra/core

The Horrra framework runtime: the code an application should not own.

Horrra used to be only a template: `bun create horrra my-app` copied the kernel, middleware,
drivers, and helpers into your repository, so `bun update` could not touch them and every
upgrade was a merge. Now the framework is a dependency, the way Laravel is:

| Owned by `@horrra/core` | Owned by the application |
| --- | --- |
| Kernel wiring helpers, container type, router | `app/Kernel.ts` (the composition point) |
| Middleware, CSRF, cookies, redirects, FormRequest | `app/Http/Controllers` |
| Database drivers, migrator, transaction, schema builder | `database/migrations`, `database/schema.ts` |
| Session, storage, cache, rate limit | `resources/views` |
| Queue, scheduler, mail, notifications | `app/Models`, `app/Notifications`, `app/Scheduler/tasks.ts` |
| Auth (Gate, refresh/remember tokens), Support, Views engine | `app/Lang`, `app/Auth/abilities.ts`, `routes/` |

An app upgrade is now two things: `bun update @horrra/core` for the framework, and
`horrra upgrade` for the template files you own.

## How resolution works

`packages/core/package.json`:

```json
{ "name": "@horrra/core", "type": "module", "files": ["app"],
  "exports": {
    "./package.json": "./package.json",
    "./Database/Schema": "./app/Database/Schema/index.ts",
    "./Queue/Jobs": "./app/Queue/Jobs/index.ts",
    "./Http/Middleware": "./app/Http/Middleware/index.ts",
    "./*": "./app/*.ts"
  } }
```

The three explicit entries are directory imports, which the `./*` → `./app/*.ts` wildcard
cannot produce (it always maps to a file).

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
| `bun run scaffold` | copies `packages/core` and rewrites the dependency to `file:./packages/core` |
| `bun run typecheck` | clean, `exports` resolves for TypeScript |
| `Lang` round trip | `registerCatalogs(app catalogs)` then `t("app.welcome")` returns English and Indonesian |
| Auth contract | middleware resolves users through `useAuthModel(User)` |
| Views | `registerTemplates(...)` renders `/`, `/login`, and the dashboard |
| `bun run migrate` | 11 migrations applied |
| `bun src/server.ts` | boots, `GET /api/health` 200, `GET /` 200 |
| `GET /login` | renders with a CSRF token produced by `@horrra/core/Support/encoding` |
| `bun build src/worker.ts` | bundles 145 modules with the package inlined |
| `wrangler deploy --dry-run` | bundles successfully |

## What still has to happen before publishing

- Publish `@horrra/core` 0.1.0 first: the template imports it at runtime, and the `horrra`
  release workflow already refuses to publish while the range does not resolve on npm.
- The template dependency range (`^0.1.0`) has to move forward with each core minor, and
  `horrra upgrade` merges that change into a project's `package.json`.

Local development is already covered: both scaffolders skip the repository's `packages/`
directory, copy only `packages/core` into the new project, and rewrite the dependency to
`file:./packages/core`. `bun run scaffold my-app` therefore installs and boots without
waiting for a publish. Published templates have no `packages/`, so they keep the semver
range. The upgrade tracker ignores `packages/` in both cases.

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
