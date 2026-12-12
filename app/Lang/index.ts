/**
 * The application's translation catalogs.
 *
 * `createApp` registers these into the framework (`@horrra/core/Support/lang`),
 * so the framework ships the translation engine and the app owns the strings.
 */
import { en } from "./en";
import { id } from "./id";

export const catalogs = { en, id };
export type CatalogName = keyof typeof catalogs;

export { en, id };
