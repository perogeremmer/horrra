import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isSessionId, type SessionPayload, type SessionStore } from "../types";

interface FileEntry {
  expiresAt: number;
  payload: SessionPayload;
}

/**
 * File-backed session driver (Bun only, similar to Laravel's `file` driver).
 *
 * One file per session: `<dir>/<id>.json` holds the payload plus the expiry time,
 * so expiry stays correct even when the file has not been cleaned up yet.
 */
export class FileSessionStore implements SessionStore {
  readonly name = "file";

  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  #pathFor(id: string): string {
    if (!isSessionId(id)) throw new Error(`Invalid session id: "${id}"`);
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
      // the file is already gone
    }
  }
}
