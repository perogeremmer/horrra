import { base64UrlDecode, base64UrlEncode, textDecoder, textEncoder } from "./encoding";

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
    throw new CryptError("APP_KEY belum diatur. Panggil Crypt.use(key) lewat createApp().");
  }
  return activeSecret;
}

/**
 * Turunkan kunci AES-256 dari passphrase: SHA-256 cukup untuk starter,
 * dan hasilnya selalu 32 byte sesuai kebutuhan AES-256-GCM.
 */
async function importKey(passphrase: string): Promise<CryptoKey> {
  if (!passphrase) throw new CryptError("APP_KEY tidak boleh kosong");

  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(passphrase));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export interface EncryptOptions {
  /** Data tambahan yang ikut ditandatangani (AAD). */
  context?: string;
}

/**
 * Enkripsi simetris AES-256-GCM, portabel di Bun dan Workers.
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

  /** Gagal (CryptError) bila payload diubah, versi salah, atau kunci beda. */
  async decrypt<T = unknown>(payload: string, options: EncryptOptions = {}): Promise<T> {
    if (typeof payload !== "string") throw new CryptError("Payload terenkripsi harus string");

    const parts = payload.split(".");
    if (parts.length !== 3 || parts[0] !== VERSION) {
      throw new CryptError("Format payload terenkripsi tidak dikenali");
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
      throw new CryptError("Gagal mendekripsi payload (kunci salah atau data diubah)");
    }
  },
};
