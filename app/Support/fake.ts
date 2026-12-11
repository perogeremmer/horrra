/**
 * Helper data palsu untuk factory dan test. Sengaja tanpa dependency:
 * cukup acak yang stabil dibaca, bukan faker lengkap.
 */
import { randomToken } from "./encoding";

const FIRST_NAMES = [
  "Budi",
  "Siti",
  "Andi",
  "Rina",
  "Dewi",
  "Agus",
  "Maya",
  "Fajar",
  "Nadia",
  "Rizky",
];

const LAST_NAMES = [
  "Santoso",
  "Aminah",
  "Wijaya",
  "Pratama",
  "Lestari",
  "Nugroho",
  "Saputra",
  "Halim",
];

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

export function fakeName(): string {
  return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
}

export function fakeEmail(prefix = "user"): string {
  return `${prefix}-${randomToken(6).toLowerCase()}@example.com`;
}

export function fakeSentence(words = 4): string {
  const pool = ["halo", "dunia", "catatan", "contoh", "data", "uji", "artikel", "ringkas"];
  return Array.from({ length: words }, () => pick(pool)).join(" ");
}

export function fakeInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function fakeBoolean(): boolean {
  return Math.random() < 0.5;
}
