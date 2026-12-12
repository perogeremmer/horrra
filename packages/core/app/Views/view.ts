import { Eta } from "eta";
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

/**
 * Precompiled templates, registered by the application.
 *
 * `bun run build:views` writes `resources/views/generated/templates.ts` inside
 * the app, and `createApp` hands that bundle to `registerTemplates`, so the
 * engine stays in the package while the views stay in the app.
 */
export type TemplateBundle = Record<string, unknown>;

const templates: TemplateBundle = {};

export function registerTemplates(bundle: TemplateBundle): void {
  for (const [name, template] of Object.entries(bundle)) {
    eta.templatesSync.define(name, template as never);
    templates[name] = template;
  }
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
