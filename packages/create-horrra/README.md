# create-horrra

Scaffold a [Horrra](https://github.com/perogeremmer/horrra) project.

```bash
bun create horrra my-app
# or
bunx create-horrra my-app
```

Options:

| Flag | Effect |
| --- | --- |
| `--dir=<path>` | Where to create the project (default: current directory) |
| `--template=<dir\|git-url>` | Use a local checkout or a git repository instead of npm |
| `--template=horrra@0.4.0` | Pin a published template version |
| `--no-install` | Skip `bun install` |
| `--no-git` | Skip `git init` |
| `--force` | Continue when the target directory is not empty |

What it does:

1. Resolves the template: `--template`, then `HORRRA_TEMPLATE`, then the published `horrra`
   package on npm.
2. Copies it, skipping `node_modules`, `.git`, `.wrangler`, `dist`, local databases,
   `.dev.vars`, the template's own `.env`, and the starter's release workflow.
3. Rewrites `package.json` for your app name, creates `.env` from `.env.example`, and writes
   a `.gitignore` when the tarball does not carry one.
4. Runs `git init` and `bun install` unless told otherwise.

The template itself lives in the [horrra](https://github.com/perogeremmer/horrra) repository.

## Starter variants

```bash
bun create horrra my-app              # asks: full, minimal, or api
bun create horrra my-app --minimal    # framework + auth only
bun create horrra my-app --api        # JSON only: no views, no web routes
bun create horrra my-app --full       # framework + auth + demo domain (default)
```

`minimal` and `api` are produced from the same template: the extra files are deleted and the
remaining files lose their `@demo:start` / `@demo:end` blocks (and, for `api`, the
`@web:start` / `@web:end` HTML layer). The removed paths are stored in
`.horrra.json` as `excluded`, which keeps `horrra upgrade` from bringing them back.

## Provenance

After copying the template, `create-horrra` writes `.horrra.json` with the template version
and the sha256 of every delivered file. `horrra upgrade` in the new project uses it to tell
your edits from upstream changes:

```bash
cd my-app
bunx horrra upgrade            # dry run
bunx horrra upgrade --apply
```

See [UPGRADING.md](../../UPGRADING.md) in the `horrra` package.
