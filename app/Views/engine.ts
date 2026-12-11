import type { EtaConfig } from "eta";

/**
 * Eta configuration shared by TWO places so the output stays consistent:
 * - `scripts/build-views.ts` when precompiling templates
 * - `app/Views/view.ts` when rendering
 */
export const etaOptions: Partial<EtaConfig> = {
  autoEscape: true,
  cache: true,
  autoTrim: [false, "nl"],
  tags: ["<%", "%>"],
  useWith: false,
  varName: "it",
};
