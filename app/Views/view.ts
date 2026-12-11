import { Eta } from "eta";
import { templates } from "../../resources/views/generated/templates";
import { etaOptions } from "./engine";

/**
 * View engine berbasis Eta (sintaks mirip Blade).
 *
 * Template di `resources/views` di-precompile oleh `bun run build:views`
 * menjadi fungsi JS murni (tanpa `new Function`), karena Cloudflare Workers
 * melarang dynamic code generation. Fungsi itu didaftarkan ke Eta di sini.
 */
const eta = new Eta(etaOptions);

// Jangan pernah menyentuh filesystem: template sudah in-memory.
eta.readFile = null as unknown as typeof eta.readFile;
eta.resolvePath = null as unknown as typeof eta.resolvePath;

for (const [name, template] of Object.entries(templates)) {
  eta.templatesSync.define(name, template);
}

export type ViewData = Record<string, unknown> & { title?: string };

/** Render template, contoh: `view("home.eta", { title: "Home" })`. */
export function view(name: string, data: ViewData = {}): string {
  if (!(name in templates)) {
    throw new Error(
      `View "${name}" tidak ditemukan. Jalankan \`bun run build:views\` setelah menambah file .eta.`,
    );
  }
  return eta.render(name, { title: "Horrra", ...data });
}

/** Untuk test/health: daftar nama view yang terdaftar. */
export function viewNames(): string[] {
  return Object.keys(templates);
}
