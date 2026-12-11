import { Eta } from "eta";
import { templates } from "../../resources/views/generated/templates";
import { etaOptions } from "./engine";

/**
 * View engine based on Eta (Blade-like syntax).
 *
 * Templates in `resources/views` are precompiled by `bun run build:views`
 * into plain JS functions (no `new Function`), because Cloudflare Workers
 * forbid dynamic code generation. Those functions are registered with Eta here.
 */
const eta = new Eta(etaOptions);

// Never touch the filesystem: templates are already in memory.
eta.readFile = null as unknown as typeof eta.readFile;
eta.resolvePath = null as unknown as typeof eta.resolvePath;

for (const [name, template] of Object.entries(templates)) {
  eta.templatesSync.define(name, template);
}

export type ViewData = Record<string, unknown> & { title?: string };

/** Render a template, for example: `view("home.eta", { title: "Home" })`. */
export function view(name: string, data: ViewData = {}): string {
  if (!(name in templates)) {
    throw new Error(
      `View "${name}" not found. Run \`bun run build:views\` after adding a .eta file.`,
    );
  }
  return eta.render(name, { title: "Horrra", ...data });
}

/** For tests/health: list of registered view names. */
export function viewNames(): string[] {
  return Object.keys(templates);
}
