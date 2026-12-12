import { base64UrlDecode, base64UrlEncode, textDecoder, textEncoder } from "@horrra/core/Support/encoding";

export const DEFAULT_APP_KEY = "dev-app-key-change-me-before-production";

const VERSION = "v1";
const IV_BYTES = 12;

let activeSecret: string | undefined;

export class CryptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptError";
  }
}

function secret(): string {
  if (!activeSecret) {
    throw new CryptError("APP_KEY is not set. Call Crypt.use(key) through createApp().");
  }
  return activeSecret;
}

/**
 * Derive an AES-256 key from the passphrase: SHA-256 is enough for a starter,
 * and the result is always 32 bytes as AES-256-GCM requires.
 */
async function importKey(passphrase: string): Promise<CryptoKey> {
  if (!passphrase) throw new CryptError("APP_KEY must not be empty");

  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(passphrase));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export interface EncryptOptions {
  /** Additional data that is signed together with the payload (AAD). */
  context?: string;
}

/**
 * AES-256-GCM symmetric encryption, portable on Bun and Workers.
 *
 * Format payload: `v1.<iv base64url>.<ciphertext base64url>`
 *
 *   const token = await Crypt.encrypt({ userId: 1 });
 *   const data = await Crypt.decrypt<{ userId: number }>(token);
 */
export const Crypt = {
  use(passphrase: string): void {
    activeSecret = passphrase;
  },

  async encrypt(value: unknown, options: EncryptOptions = {}): Promise<string> {
    const key = await importKey(secret());
    const iv = new Uint8Array(IV_BYTES);
    crypto.getRandomValues(iv);

    const plaintext = textEncoder.encode(JSON.stringify(value ?? null));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, ...(options.context ? { additionalData: textEncoder.encode(options.context) } : {}) },
      key,
      plaintext,
    );

    return [VERSION, base64UrlEncode(iv), base64UrlEncode(new Uint8Array(ciphertext))].join(".");
  },

  /**
   * Fails (CryptError) when the payload was tampered with, the version is
   * wrong, or the key differs.
   */
  async decrypt<T = unknown>(payload: string, options: EncryptOptions = {}): Promise<T> {
    if (typeof payload !== "string") throw new CryptError("Encrypted payload must be a string");

    const parts = payload.split(".");
    if (parts.length !== 3 || parts[0] !== VERSION) {
      throw new CryptError("Unrecognized encrypted payload format");
    }

    const [, ivPart, dataPart] = parts as [string, string, string];

    try {
      const key = await importKey(secret());
      const plaintext = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: base64UrlDecode(ivPart),
          ...(options.context ? { additionalData: textEncoder.encode(options.context) } : {}),
        },
        key,
        base64UrlDecode(dataPart),
      );

      return JSON.parse(textDecoder.decode(plaintext)) as T;
    } catch (error) {
      if (error instanceof CryptError) throw error;
      throw new CryptError("Failed to decrypt payload (wrong key or tampered data)");
    }
  },
};
