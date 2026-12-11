import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isSessionId, type SessionPayload, type SessionStore } from "../types";

interface FileEntry {
  expiresAt: number;
  payload: SessionPayload;
}

/**
 * Driver session berbasis file (khusus Bun, mirip driver `file` Laravel).
 *
 * Satu file per session: `<dir>/<id>.json` berisi payload + waktu kedaluwarsa,
 * sehingga expiry tetap benar walau file belum dibersihkan.
 */
export class FileSessionStore implements SessionStore {
  readonly name = "file";

  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  #pathFor(id: string): string {
    if (!isSessionId(id)) throw new Error(`Session id tidak valid: "${id}"`);
    return join(this.directory, `${id}.json`);
  }

  async read(id: string): Promise<SessionPayload | null> {
    const file = this.#pathFor(id);

    let raw: string;
    try {
      raw = await readFile(file, "utf8");
    } catch {
      return null;
    }

    try {
      const entry = JSON.parse(raw) as FileEntry;
      if (!entry || typeof entry !== "object" || entry.expiresAt <= this.now()) {
        await this.delete(id);
        return null;
      }
      return entry.payload ?? null;
    } catch {
      await this.delete(id);
      return null;
    }
  }

  async write(id: string, payload: SessionPayload, expiresAt: Date): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    const entry: FileEntry = { expiresAt: expiresAt.getTime(), payload };
    await writeFile(this.#pathFor(id), JSON.stringify(entry), "utf8");
  }

  async delete(id: string): Promise<void> {
    try {
      await unlink(this.#pathFor(id));
    } catch {
      // file sudah tidak ada
    }
  }
}
