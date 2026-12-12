# Upgrading a Horrra project

Horrra is a template, not a runtime dependency. `bun create horrra my-app` copies the
framework files into your repository, so `bun update` never changes them. Upgrading is a
deliberate step: you compare your project against a newer template and apply the parts you
did not touch yourself.

Two facts make this safe:

- `.horrra.json` (written by the scaffolder) records the template version and the sha256 of
  every file as it was delivered. Commit it: it is part of your project, and everyone on the
  team should diff against the same baseline.
- `horrra upgrade` only writes a file when **you did not change it** and **the template
  did**.

## Quick start

```bash
git switch -c chore/upgrade          # always upgrade on a branch
horrra upgrade                       # dry run against the latest release
horrra upgrade --apply               # write the safe changes
bun install
bun run migrate
bun run build
bun run typecheck && bun test
```

Nothing is written without `--apply`. Read the dry run first: it lists what will be updated,
added, removed, merged, kept, and what conflicts.

## Reading the report

```
Horrra upgrade 0.6.0 -> 0.8.0 (dry run)

updated (2):
  .env.example
  app/Scheduler/tasks.ts

added (1):
  app/Upgrade/plan.ts

merged (1):
  package.json

removed (1):
  resources/views/partials/footer.eta

conflicts (1):
  app/Http/Router.ts  -> app/Http/Router.ts.new  # modified locally and upstream

kept (local changes) (1):
  app/Models/User.ts
```

| Section | Meaning |
| --- | --- |
| `updated` | You had not touched it, the template changed it. Written on `--apply`. |
| `added` | New upstream files. Written on `--apply`. |
| `removed` | Dropped upstream and untouched locally. Deleted on `--apply`. |
| `merged` | `package.json` only, merged key by key (see below). |
| `conflicts` | Both sides changed it. The template version lands in `<path>.new`. |
| `kept` | You changed it, or you deleted it, or upstream deleted a file you edited. Never touched. |

`kept` also covers files the template no longer ships. If you edited a file that upstream
deleted, your version stays and the report says `deleted upstream, modified locally`.

## Resolving conflicts

Conflicts are never applied automatically. For each `<path>.new`:

```bash
git diff --no-index app/Http/Router.ts app/Http/Router.ts.new
# merge by hand, then:
rm app/Http/Router.ts.new
```

If you would rather take the template version and keep your old one aside:

```bash
horrra upgrade --apply --force
```

`--force` overwrites the conflict and writes your version to `<path>.bak` first. Review the
`.bak` files and delete them when you are done. The next run reports any leftover `.new`
files as `unresolved from an earlier run`.

## What `package.json` merging does

`package.json` is merged structurally instead of by hash:

- a script or dependency that only exists in the new template is **added**,
- a version bump is applied only when your value still matches the one you scaffolded with,
- your own overrides are **kept** and listed as `kept local dependencies.x ...`,
- your extra dependencies are left alone,
- keys upstream dropped are removed only if you never touched them.

## Environment variables

The report lists keys that exist in the new `.env.example` and are missing from your
`.env.example` or `.env`. They are informational: nothing is written to `.env`, because that
file is yours. Add the ones you need by hand.

## Database changes

Framework tables ship as migrations, and the new template brings its own migration files. An
upgrade adds them (they appear under `added`), so run:

```bash
bun run migrate      # applies only the new migrations
bun run schema:check # verifies database/schema.ts matches the migrations
```

Existing data is never touched by `horrra upgrade`; it only writes source files.

## Projects without `.horrra.json`

Projects scaffolded before 0.8.0 have no provenance, so the baselines are unknown. Pass the
version (or a checkout of it) you started from:

```bash
horrra upgrade --from=0.6.0 --to=latest
horrra upgrade --from=../horrra-0.6.0 --to=latest --apply
```

The `--from` template provides the baseline hashes and the `package.json` values used for the
merge. After one successful `--apply`, `.horrra.json` exists and later upgrades need no
`--from`.

`bunx horrra upgrade` also works in older projects: the `upgrade` command runs from the CLI's
own copy, not from the project's `scripts/`, so a 0.6.0 project can be upgraded by the 0.8.0
CLI.

## Choosing a source

| `--to=` value | Source |
| --- | --- |
| `latest` (default) | newest published version on npm |
| `0.8.0` or `horrra@0.8.0` | a pinned published version |
| `../horrra` or `/abs/path` | a local checkout (must contain `package.json` and `app/Kernel.ts`) |
| `https://host/repo.git` | a git repository, `#ref` selects a branch or tag |

Set `HORRRA_REGISTRY` to use a private registry or a mirror.

## Minimal projects

A project created with `--minimal` or `--api` records its `variant` and an `excluded` list in
`.horrra.json` (`api` also drops the `@web` blocks: views, web routes, and HTML error pages).
Two things follow:

- Excluded paths are never added back, even though the template still ships them.
- Marker files (`routes/web.ts`, `database/schema.ts`, and friends) are compared against a
  minimal view of the new template, so an upstream fix to one of them still arrives, without
  the demo wiring.

Switching a project from minimal to full is not automated. The honest options are a new
project, or copying the demo files you want from the template tag.

## What is never tracked

`node_modules/`, `.git/`, `.wrangler/`, `dist/`, `coverage/`, `storage/`, `packages/`,
`resources/views/generated/`, `.env*` (except `.env.example`), `.gitignore`, `bun.lock`, local
databases, logs, the generated registries (`database/*/index.ts`), and the starter's own
release workflows.
Your own files that the template never shipped are also invisible to the diff, so they are
never modified or removed.

## Framework updates vs app updates

The framework lives in `@horrra/core`, so there are two separate paths:

| What changed | How it reaches you |
| --- | --- |
| Framework code (middleware, drivers, router, session, mail, queue, and so on) | `bun update @horrra/core` |
| Template files you own (`app/Http/Controllers`, `app/Models`, `routes`, `database`, `resources/views`, config files) | `horrra upgrade` |
| Database tables the framework needs | new migration files, then `bun run migrate` |

`horrra upgrade` deliberately ignores `node_modules` and `packages/`, so it never touches the
framework copy, even when a local checkout linked it with `file:./packages/core`. After a framework update, run `bun run typecheck` and `bun test`: a major version of
`@horrra/core` may change a contract, and the release notes say so.

Three contracts are yours to wire, and they are the only places where the framework calls
into the app:

- `app/Lang/index.ts` teaches the framework your translation catalogs,
- `app/Models/User.ts` is registered with `useAuthModel(User)` so middleware can resolve
  users,
- `resources/views/generated/templates.ts` is registered with `registerTemplates(...)`.

All three happen in `app/Kernel.ts`.

## Rules of thumb

- Upgrade on a branch, with a clean git status, so `git diff` shows exactly what landed.
- One version at a time when the release notes mention a breaking change; jumping several
  versions at once works but makes the diff harder to read.
- Never hand-edit `.horrra.json`. If you must, delete it and upgrade with `--from=` instead.
- Do not delete `kept` files just because the report lists them; that section means "we left
  your work alone".
- Re-run `horrra upgrade` after resolving conflicts: it should report `Already up to date`.
