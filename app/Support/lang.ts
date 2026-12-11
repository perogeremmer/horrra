import { en } from "../Lang/en";
import { id } from "../Lang/id";

export type Translations = Record<string, string>;

const CATALOGS: Record<string, Translations> = { en, id };

let activeLocale = "en";
let fallbackLocale = "en";

function interpolate(template: string, params: Record<string, string | number>): string {
  return template.replace(/:([A-Za-z0-9_]+)/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export interface LangOptions {
  locale?: string;
  fallback?: string;
}

/**
 * Terjemahan sederhana dengan file katalog per bahasa.
 *
 *   Lang.use("id", "en");
 *   t("app.welcome", { app: "Horrra" });   // "Selamat datang di Horrra"
 */
export const Lang = {
  use(locale?: string, fallback?: string): void {
    if (locale && locale in CATALOGS) activeLocale = locale;
    if (fallback && fallback in CATALOGS) fallbackLocale = fallback;
  },

  get locale(): string {
    return activeLocale;
  },

  get fallback(): string {
    return fallbackLocale;
  },

  locales(): string[] {
    return Object.keys(CATALOGS).sort();
  },

  setLocale(locale: string): void {
    if (!(locale in CATALOGS)) throw new Error(`Locale "${locale}" tidak tersedia`);
    activeLocale = locale;
  },

  has(key: string, locale = activeLocale): boolean {
    return CATALOGS[locale]?.[key] !== undefined;
  },

  /** Cari di locale aktif, lalu fallback, lalu kembalikan key-nya. */
  t(key: string, params: Record<string, string | number> = {}, locale = activeLocale): string {
    const template = CATALOGS[locale]?.[key] ?? CATALOGS[fallbackLocale]?.[key];

    return template === undefined ? key : interpolate(template, params);
  },
};

/** Pintasan, dipakai juga di view: `it.t("app.welcome", { app: "Horrra" })`. */
export function t(key: string, params: Record<string, string | number> = {}): string {
  return Lang.t(key, params);
}
