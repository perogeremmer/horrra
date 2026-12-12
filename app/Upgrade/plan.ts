/**
 * Three-way planning for `horrra upgrade`.
 *
 * Two baselines answer two different questions:
 *   - `baseline` (hashes from `.horrra.json`) tells whether a file was changed
 *     locally since it was scaffolded.
 *   - `target` hashes tell whether the upstream template changed it.
 *
 * Only when both changed is a file reported as a conflict, so local edits are
 * never silently overwritten.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isTracked, snapshot } from "./files";
import type { PackageSnapshot } from "./manifest";

export type ActionKind = "update" | "add" | "remove" | "keep" | "conflict" | "merge" | "same";

export interface UpgradeAction {
  kind: ActionKind;
  path: string;
  reason?: string;
}

export interface EnvReport {
  /** Keys present in the new `.env.example` but missing from the local one. */
  addedKeys: string[];
  /** Keys present in the new `.env.example` but missing from the local `.env`. */
  missingInEnvFile: string[];
}

export interface UpgradePlan {
  fromVersion: string;
  toVersion: string;
  actions: UpgradeAction[];
  summary: Record<ActionKind, number>;
  conflicts: string[];
  env: EnvReport;
  packageChanges: string[];
  mergedPackage?: Record<string, unknown> | null;
}

export interface PlanInput {
  localDir: string;
  targetDir: string;
  baseline: Record<string, string>;
  baselinePackage?: PackageSnapshot;
  /** Paths the scaffold left out on purpose (a minimal project), never added. */
  excluded?: string[];
  fromVersion: string;
  toVersion: string;
}

/** True when the path, or a directory above it, was excluded at scaffold time. */
export function isExcluded(path: string, excluded?: string[]): boolean {
  if (!excluded || excluded.length === 0) return false;

  return excluded.some((entry) => path === entry || path.startsWith(`${entry}/`));
}

const KIND_ORDER: ActionKind[] = [
  "update",
  "add",
  "merge",
  "remove",
  "keep",
  "conflict",
  "same",
];

export function emptySummary(): Record<ActionKind, number> {
  return { update: 0, add: 0, remove: 0, keep: 0, conflict: 0, merge: 0, same: 0 };
}

export function sortActions(actions: UpgradeAction[]): UpgradeAction[] {
  return [...actions].sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.path.localeCompare(b.path),
  );
}

export function envKeys(content: string): string[] {
  const keys = new Set<string>();

  for (const line of content.split("\n")) {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line);
    if (match?.[1]) keys.add(match[1]);
  }

  return [...keys];
}

const PACKAGE_MAPS = ["scripts", "dependencies", "devDependencies"] as const;

/**
 * Merge the package.json maps key by key.
 *
 * A key is taken from the new template only when the local value is still the
 * one that was scaffolded, so a user who bumped a dependency keeps their bump.
 */
export function mergePackageJson(input: {
  base?: PackageSnapshot;
  local: Record<string, unknown>;
  target: Record<string, unknown>;
}): { merged: Record<string, unknown>; changes: string[] } {
  const merged: Record<string, unknown> = { ...input.local };
  const changes: string[] = [];

  for (const map of PACKAGE_MAPS) {
    const base = (input.base?.[map] ?? {}) as Record<string, string>;
    const local = (input.local[map] ?? {}) as Record<string, string>;
    const target = (input.target[map] ?? {}) as Record<string, string>;
    const result: Record<string, string> = { ...local };

    for (const key of Object.keys(target)) {
      const next = target[key] ?? "";
      const current = local[key];
      const before = base[key];

      if (current === undefined) {
        result[key] = next;
        changes.push(`added ${map}.${key} ${next}`);
        continue;
      }

      if (current === next) continue;

      // A project can link the framework from a checkout (`file:`); a template
      // range must not replace that.
      if (/^(file|link|workspace):/.test(current)) continue;

      if (before !== undefined && current === before) {
        result[key] = next;
        changes.push(`updated ${map}.${key} ${current} -> ${next}`);
        continue;
      }

      changes.push(`kept local ${map}.${key} ${current} (template has ${next})`);
    }

    for (const key of Object.keys(local)) {
      if (key in target) continue;
      if (base[key] !== undefined && base[key] === local[key]) {
        delete result[key];
        changes.push(`removed ${map}.${key}`);
      }
    }

    // Keep the user's key order so an unchanged package.json stays byte-identical.
    merged[map] = result;
  }

  return { merged, changes };
}

async function readJson(path: string): Promise<Record<string, unknown> | null> {
  if (!existsSync(path)) return null;

  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function readText(path: string): Promise<string | null> {
  if (!existsSync(path)) return null;
  return readFile(path, "utf8");
}

export async function planUpgrade(input: PlanInput): Promise<UpgradePlan> {
  const local = await snapshot(input.localDir);
  const target = await snapshot(input.targetDir);

  const paths = new Set<string>([...Object.keys(input.baseline), ...Object.keys(target)]);
  const actions: UpgradeAction[] = [];

  const push = (kind: ActionKind, path: string, reason?: string): void => {
    actions.push(reason ? { kind, path, reason } : { kind, path });
  };

  for (const path of [...paths].sort()) {
    if (path === "package.json") continue;

    // Old manifests can list files the current rules ignore (for example
    // .gitignore, which npm tarballs cannot ship). Never remove or rewrite
    // something we no longer track.
    if (!isTracked(path)) continue;

    // A minimal project removed these deliberately: do not bring them back.
    if (isExcluded(path, input.excluded)) continue;

    const before = input.baseline[path];
    const next = target[path];
    const current = local[path];

    // Unchanged upstream: never touch the local file.
    if (before !== undefined && next !== undefined && before === next) {
      push(current !== undefined && current !== before ? "keep" : "same", path);
      continue;
    }

    // Dropped upstream.
    if (before !== undefined && next === undefined) {
      if (current === undefined) push("same", path);
      else if (current === before) push("remove", path);
      else push("keep", path, "deleted upstream, modified locally");
      continue;
    }

    // Added upstream.
    if (before === undefined && next !== undefined) {
      if (current === undefined) push("add", path);
      else if (current === next) push("same", path);
      else push("conflict", path, "created locally and upstream");
      continue;
    }

    // Changed upstream and the local file is unchanged.
    if (current === undefined) {
      push("keep", path, "deleted locally");
      continue;
    }

    if (current === before) {
      push("update", path);
      continue;
    }

    if (current === next) {
      push("same", path);
      continue;
    }

    push("conflict", path, "modified locally and upstream");
  }

  // package.json is merged structurally instead of by hash.
  let packageChanges: string[] = [];
  let mergedPackage: Record<string, unknown> | null = null;
  const localPackage = await readJson(join(input.localDir, "package.json"));
  const targetPackage = await readJson(join(input.targetDir, "package.json"));

  if (localPackage && targetPackage) {
    const result = mergePackageJson({
      base: input.baselinePackage,
      local: localPackage,
      target: targetPackage,
    });
    mergedPackage = result.merged;
    packageChanges = result.changes;

    const changed = JSON.stringify(result.merged) !== JSON.stringify(localPackage);
    push(changed ? "merge" : "same", "package.json");
  }

  // Env keys the user still has to add by hand.
  const targetExample = await readText(join(input.targetDir, ".env.example"));
  const localExample = await readText(join(input.localDir, ".env.example"));
  const localEnv = await readText(join(input.localDir, ".env"));

  const targetKeys = targetExample ? envKeys(targetExample) : [];
  const localKeys = new Set(localExample ? envKeys(localExample) : []);
  const envFileKeys = new Set(localEnv ? envKeys(localEnv) : []);

  const env: EnvReport = {
    addedKeys: targetKeys.filter((key) => !localKeys.has(key)),
    missingInEnvFile: localEnv ? targetKeys.filter((key) => !envFileKeys.has(key)) : [],
  };

  const summary = emptySummary();
  for (const action of actions) summary[action.kind] += 1;

  return {
    fromVersion: input.fromVersion,
    toVersion: input.toVersion,
    actions: sortActions(actions),
    summary,
    conflicts: actions.filter((action) => action.kind === "conflict").map((action) => action.path),
    env,
    packageChanges,
    mergedPackage,
  };
}
