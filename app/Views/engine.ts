import type { EtaConfig } from "eta";

/**
 * Konfigurasi Eta yang dipakai DUA tempat supaya output konsisten:
 * - `scripts/build-views.ts` saat precompile template
 * - `app/Views/view.ts` saat render
 */
export const etaOptions: Partial<EtaConfig> = {
  autoEscape: true,
  cache: true,
  autoTrim: [false, "nl"],
  tags: ["<%", "%>"],
  useWith: false,
  varName: "it",
};
