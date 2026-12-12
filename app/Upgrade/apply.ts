/**
 * Apply an upgrade plan to the project directory.
 *
 * Conflicts are written next to the local file as `<path>.new`, so the user
 * decides what wins. `--force` overwrites them and keeps a `.bak` instead.
 */
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { UpgradePlan } from "./plan";

export interface ApplyResult {
  written: string[];
  removed: string[];
  conflicts: string[];
  backups: string[];
}

export interface ApplyOptions {
  localDir: string;
  targetDir: string;
  plan: UpgradePlan;
  force?: boolean;
}

async function writeLocal(localDir: string, path: string, content: string): Promise<void> {
  const destination = join(localDir, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, content, "utf8");
}

export async function applyPlan(options: ApplyOptions): Promise<ApplyResult> {
  const { localDir, targetDir, plan, force = false } = options;
  const result: ApplyResult = { written: [], removed: [], conflicts: [], backups: [] };

  for (const action of plan.actions) {
    const source = join(targetDir, action.path);
    const destination = join(localDir, action.path);

    if (action.kind === "update" || action.kind === "add") {
      if (!existsSync(source)) continue;
      await writeLocal(localDir, action.path, await readFile(source, "utf8"));
      result.written.push(action.path);
      continue;
    }

    if (action.kind === "merge" && action.path === "package.json" && plan.mergedPackage) {
      await writeLocal(localDir, action.path, `${JSON.stringify(plan.mergedPackage, null, 2)}\n`);
      result.written.push(action.path);
      continue;
    }

    if (action.kind === "remove") {
      if (!existsSync(destination)) continue;
      await rm(destination, { force: true });
      result.removed.push(action.path);
      continue;
    }

    if (action.kind !== "conflict") continue;

    if (!existsSync(source)) continue;
    const incoming = await readFile(source, "utf8");

    if (force) {
      if (existsSync(destination)) {
        await copyFile(destination, `${destination}.bak`);
        result.backups.push(`${action.path}.bak`);
      }
      await writeLocal(localDir, action.path, incoming);
      result.written.push(action.path);
      continue;
    }

    await writeLocal(localDir, `${action.path}.new`, incoming);
    result.conflicts.push(action.path);
  }

  return result;
}
