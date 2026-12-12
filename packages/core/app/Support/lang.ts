export type Translations = Record<string, string>;

/**
 * Catalogs are owned by the application, not by the framework.
 *
 * The app calls `registerCatalogs({ en, id })` once at boot (see
 * `app/Kernel.ts`), the same way Laravel loads `lang/` files. The framework
 * only knows how to look keys up.
 */
let CATALOGS: Record<string, Translations> = {};

export function registerCatalogs(catalogs: Record<string, Translations>): void {
  CATALOGS = { ...CATALOGS, ...catalogs };
}

export function registeredLocales(): string[] {
  return Object.keys(CATALOGS).sort();
}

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
 * Simple translation with one catalog file per language.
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
    return registeredLocales();
  },

  setLocale(locale: string): void {
    if (!(locale in CATALOGS)) throw new Error(`Locale "${locale}" is not available`);
    activeLocale = locale;
  },

  has(key: string, locale = activeLocale): boolean {
    return CATALOGS[locale]?.[key] !== undefined;
  },

  /** Look in the active locale, then the fallback, then return the key itself. */
  t(key: string, params: Record<string, string | number> = {}, locale = activeLocale): string {
    const template = CATALOGS[locale]?.[key] ?? CATALOGS[fallbackLocale]?.[key];

    return template === undefined ? key : interpolate(template, params);
  },
};

/** Shorthand, also used in views: `it.t("app.welcome", { app: "Horrra" })`. */
export function t(key: string, params: Record<string, string | number> = {}): string {
  return Lang.t(key, params);
}
