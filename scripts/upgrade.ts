#!/usr/bin/env bun
/**
 * Diff this project against a newer Horrra template and apply the safe parts.
 *
 *   horrra upgrade                       # dry run against the latest release
 *   horrra upgrade --to=0.7.0 --apply
 *   horrra upgrade --to=../horrra --apply --force
 *   horrra upgrade --from=0.6.0 --to=latest   # project without .horrra.json
 *
 * Nothing is written unless `--apply` is passed. Files changed on both sides
 * are written as `<path>.new` instead of being overwritten.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pendingConflicts, snapshot } from "../app/Upgrade/files";
import {
  readManifest,
  writeManifest,
  MANIFEST_FILE,
  TEMPLATE_NAME,
  type PackageSnapshot,
} from "../app/Upgrade/manifest";
import { planUpgrade, type UpgradePlan } from "../app/Upgrade/plan";
import { applyPlan } from "../app/Upgrade/apply";
import { resolveSource, looksLikeTemplate, UpgradeSourceError } from "../app/Upgrade/source";
import { prepareTarget } from "../app/Upgrade/variant";

interface Options {
  project: string;
  to: string;
  from?: string;
  apply: boolean;
  force: boolean;
  json: boolean;
  help: boolean;
}

function usage(): string {
  return `
horrra upgrade: bring a scaffolded project up to a newer template

Usage:
  horrra upgrade [--to=<dir|version|git-url>] [--apply] [options]

Options:
  --to=<spec>       Target template (default: latest on npm)
  --from=<spec>     Baseline template for projects without ${MANIFEST_FILE}
  --project=<dir>   Project directory (default: current directory)
  --apply           Write the changes (default: dry run)
  --force           Overwrite conflicts and keep a .bak of the local file
  --json            Machine readable report
  --help            Show this help

How it works:
  1. ${MANIFEST_FILE} stores the template version and the hash of every file as delivered.
  2. A file is updated only when you did not touch it and the template did.
  3. A file you changed is kept. If the template changed it too, the new version
     is written next to it as <path>.new so you can merge by hand.

Examples:
  horrra upgrade
  horrra upgrade --to=0.7.0 --apply
  horrra upgrade --to=../horrra --apply
  horrra upgrade --from=0.6.0 --to=latest --apply
`;
}

function parseArgs(argv: string[]): Options {
  const value = (flag: string): string | undefined =>
    argv.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);

  return {
    project: resolve(value("--project") ?? process.cwd()),
    to: value("--to") ?? "latest",
    from: value("--from"),
    apply: argv.includes("--apply"),
    force: argv.includes("--force"),
    json: argv.includes("--json"),
    help: argv.includes("--help") || argv.includes("-h"),
  };
}

function formatPlan(plan: UpgradePlan, applied: boolean, pending: string[] = []): string {
  const lines: string[] = [];
  const verb = applied ? "" : " (dry run)";
  lines.push(`Horrra upgrade ${plan.fromVersion} -> ${plan.toVersion}${verb}`);
  lines.push("");

  const groups: Array<[string, string]> = [
    ["update", "updated"],
    ["add", "added"],
    ["merge", "merged"],
    ["remove", "removed"],
    ["conflict", "conflicts"],
    ["keep", "kept (local changes)"],
  ];

  for (const [kind, label] of groups) {
    const actions = plan.actions.filter((action) => action.kind === kind);
    if (actions.length === 0) continue;

    lines.push(`${label} (${actions.length}):`);
    for (const action of actions) {
      const suffix = action.reason ? `  # ${action.reason}` : "";
      const target = kind === "conflict" && !applied ? `  -> ${action.path}.new` : "";
      lines.push(`  ${action.path}${target}${suffix}`);
    }
    lines.push("");
  }

  if (plan.packageChanges.length > 0) {
    lines.push("package.json:");
    for (const change of plan.packageChanges) lines.push(`  ${change}`);
    lines.push("");
  }

  if (plan.env.addedKeys.length > 0) {
    lines.push("new env keys in .env.example:");
    for (const key of plan.env.addedKeys) lines.push(`  ${key}`);
    lines.push("");
  }

  if (plan.env.missingInEnvFile.length > 0) {
    lines.push("add to your .env:");
    for (const key of plan.env.missingInEnvFile) lines.push(`  ${key}`);
    lines.push("");
  }

  const summary = plan.summary;
  const touched =
    summary.update + summary.add + summary.merge + summary.remove + summary.conflict;

  if (touched === 0 && plan.packageChanges.length === 0 && plan.env.missingInEnvFile.length === 0) {
    lines.push("Already up to date.");
    lines.push("");
    return lines.join("\n");
  }

  if (pending.length > 0) {
    lines.push(`unresolved from an earlier run (${pending.length}): ${pending.join(", ")}`);
    lines.push("");
  }

  lines.push("next:");
  if (plan.packageChanges.some((change) => !change.startsWith("kept local"))) {
    lines.push("  bun install");
  }
  if (summary.add > 0 || summary.update > 0) lines.push("  bun run build");
  lines.push("  bun run migrate");
  if (plan.conflicts.length > 0 && applied) {
    lines.push(`  resolve ${plan.conflicts.length} conflict file(s), then delete the .new files`);
  }
  lines.push("");

  if (!applied) lines.push("Nothing was written. Re-run with --apply.");
  else lines.push("Manifest updated in " + MANIFEST_FILE + ".");

  return lines.join("\n");
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(usage());
    return 0;
  }

  const projectFile = join(options.project, "package.json");
  if (!existsSync(projectFile) || !existsSync(join(options.project, "app", "Kernel.ts"))) {
    console.error(
      `Not a Horrra project: ${options.project}\nRun this inside a project created with \`bun create horrra\`.`,
    );
    return 1;
  }

  const manifest = await readManifest(options.project);
  let baseline: Record<string, string> | undefined;
  let baselinePackage = manifest?.package;
  let fromVersion = manifest?.version;
  let baselineCleanup: (() => Promise<void>) | undefined;

  if (!manifest) {
    if (!options.from) {
      console.error(
        `No ${MANIFEST_FILE} in ${options.project}.\n\n` +
          "This project was scaffolded before provenance tracking, so the baselines are unknown.\n" +
          "Pass the version you started from, or a checkout of it:\n\n" +
          "  horrra upgrade --from=0.6.0 --to=latest\n" +
          "  horrra upgrade --from=../horrra-0.6.0 --to=latest\n",
      );
      return 1;
    }

    const base = await resolveSource(options.from);
    baselineCleanup = base.cleanup;
    baseline = await snapshot(base.dir);
    fromVersion = base.version;

    const parsed = JSON.parse(await readFile(join(base.dir, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    baselinePackage = {
      scripts: parsed.scripts ?? {},
      dependencies: parsed.dependencies ?? {},
      devDependencies: parsed.devDependencies ?? {},
    };

    if (!(await looksLikeTemplate(base.dir))) {
      await base.cleanup?.();
      throw new UpgradeSourceError(`${base.dir} is not a Horrra template`);
    }
  }

  const target = await resolveSource(options.to, process.env.HORRRA_REGISTRY);
  let prepared: { dir: string; cleanup?: () => Promise<void> } | undefined;

  try {
    if (!(await looksLikeTemplate(target.dir))) {
      throw new UpgradeSourceError(`${target.dir} is not a Horrra template`);
    }

    // A minimal project diffs against the same variant, with markers stripped.
    prepared = await prepareTarget(target.dir, manifest?.variant);
    const plan = await planUpgrade({
      localDir: options.project,
      targetDir: prepared.dir,
      baseline: baseline ?? manifest?.files ?? {},
      baselinePackage,
      excluded: manifest?.excluded,
      fromVersion: fromVersion ?? "unknown",
      toVersion: target.version,
    });

    let applied = false;
    let conflicts: string[] = [];

    if (options.apply) {
      const result = await applyPlan({
        localDir: options.project,
        targetDir: prepared.dir,
        plan,
        force: options.force,
      });
      conflicts = result.conflicts;
      applied = true;

      // The new baseline is the target template itself: files we kept or parked
      // as conflicts stay "locally modified" against it, which is the truth.
      const previous = await readManifest(options.project);

      await writeManifest(options.project, {
        template: TEMPLATE_NAME,
        version: target.version,
        source: target.label,
        ...(previous?.commit ? { commit: previous.commit } : {}),
        ...(previous?.variant ? { variant: previous.variant } : {}),
        ...(previous?.excluded ? { excluded: previous.excluded } : {}),
        createdAt: previous?.createdAt ?? new Date().toISOString(),
        upgradedAt: new Date().toISOString(),
        package: await readPackageOf(target.dir),
        files: await snapshot(target.dir),
      });
    }

    if (options.json) {
      console.log(
        JSON.stringify(
          {
            from: plan.fromVersion,
            to: plan.toVersion,
            applied,
            summary: plan.summary,
            actions: plan.actions,
            conflicts,
            env: plan.env,
            packageChanges: plan.packageChanges,
          },
          null,
          2,
        ),
      );
    } else {
      console.log(formatPlan(plan, applied, await pendingConflicts(options.project)));
    }

    return 0;
  } finally {
    await prepared?.cleanup?.();
    await target.cleanup?.();
    await baselineCleanup?.();
  }
}

/** The template's package.json maps, used as the baseline for the next merge. */
async function readPackageOf(dir: string): Promise<PackageSnapshot> {
  const parsed = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  return {
    scripts: parsed.scripts ?? {},
    dependencies: parsed.dependencies ?? {},
    devDependencies: parsed.devDependencies ?? {},
  };
}

try {
  process.exit(await main());
} catch (error) {
  if (error instanceof UpgradeSourceError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }

  throw error;
}
