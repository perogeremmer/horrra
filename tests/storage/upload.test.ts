import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectFileType } from "../../app/Support/fileType";
import { UploadedFile } from "../../app/Support/UploadedFile";
import { HttpError } from "../../app/Support/HttpError";
import { Uploader, sanitizeFileName } from "../../app/Storage/Uploader";
import { MemoryStorageDriver } from "../../app/Storage/drivers/MemoryStorageDriver";
import { LocalStorageDriver } from "../../app/Storage/drivers/LocalStorageDriver";
import {
  R2StorageDriver,
  type R2BucketLike,
  type R2ObjectBodyLike,
} from "../../app/Storage/drivers/R2StorageDriver";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]);
const GIF = new Uint8Array([...Buffer.from("GIF89a"), 1, 0, 1, 0]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0x20, 0, 0, 0, ...Buffer.from("WEBP")]);
const PDF = new Uint8Array([...Buffer.from("%PDF-1.7"), 0x0a, 0x25]);

function uploaded(bytes: Uint8Array, name: string, type = "application/octet-stream"): UploadedFile {
  return new UploadedFile(new File([bytes], name, { type }));
}

describe("detectFileType", () => {
  test("mengenali format yang didukung", () => {
    expect(detectFileType(PNG)).toMatchObject({ kind: "image", mime: "image/png", extension: "png" });
    expect(detectFileType(JPEG)).toMatchObject({ mime: "image/jpeg", extension: "jpg" });
    expect(detectFileType(GIF)).toMatchObject({ mime: "image/gif", extension: "gif" });
    expect(detectFileType(WEBP)).toMatchObject({ mime: "image/webp", extension: "webp" });
    expect(detectFileType(PDF)).toMatchObject({ kind: "pdf", mime: "application/pdf" });
  });

  test("menolak konten lain", () => {
    expect(detectFileType(new Uint8Array([...Buffer.from("<html><script>")]))).toBeNull();
    expect(detectFileType(new Uint8Array([...Buffer.from("MZ")]))).toBeNull();
    expect(detectFileType(new Uint8Array(0))).toBeNull();
    // RIFF tapi bukan WEBP (misal WAV)
    expect(
      detectFileType(new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WAVE")])),
    ).toBeNull();
  });
});

describe("sanitizeFileName", () => {
  test("membuang path dan karakter kontrol", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("foto cantik.png")).toBe("foto cantik.png");
    expect(sanitizeFileName('na"ma\u0000.png')).toBe("nama.png");
    expect(sanitizeFileName("")).toBe("file");
    expect(sanitizeFileName("a".repeat(300)).length).toBe(120);
  });
});

describe("Uploader", () => {
  test("menyimpan PNG dengan nama acak + metadata asli", async () => {
    const storage = new MemoryStorageDriver();
    const uploader = new Uploader(storage, { directory: "uploads", maxBytes: 1024 });

    const stored = await uploader.store(uploaded(PNG, "../../foto.png"));

    expect(stored.mime).toBe("image/png");
    expect(stored.originalName).toBe("foto.png");
    expect(stored.size).toBe(PNG.byteLength);
    expect(stored.path).toMatch(/^uploads\/\d{4}\/\d{2}\/[A-Za-z0-9_-]+\.png$/);
    expect(await storage.exists(stored.path)).toBe(true);
  });

  test("menerima PDF dan menghitung ukuran dari isi file", async () => {
    const storage = new MemoryStorageDriver();
    const stored = await new Uploader(storage).store(uploaded(PDF, "laporan.pdf"));

    expect(stored.mime).toBe("application/pdf");
    expect(stored.kind).toBe("pdf");
    expect((await storage.get(stored.path))?.bytes.byteLength).toBe(PDF.byteLength);
  });

  test("menolak file kosong", async () => {
    const uploader = new Uploader(new MemoryStorageDriver());

    await expect(uploader.store(uploaded(new Uint8Array(0), "kosong.png"))).rejects.toMatchObject({
      status: 422,
    });
  });

  test("menolak file melebihi batas", async () => {
    const uploader = new Uploader(new MemoryStorageDriver(), { maxBytes: 8 });

    await expect(uploader.store(uploaded(PNG, "besar.png"))).rejects.toMatchObject({ status: 413 });
  });

  test("menolak tipe yang tidak dikenali walau ekstensi .png", async () => {
    const uploader = new Uploader(new MemoryStorageDriver());

    await expect(
      uploader.store(uploaded(new Uint8Array([...Buffer.from("<svg onload=alert(1)>")]), "x.png")),
    ).rejects.toMatchObject({ status: 422 });
  });

  test("menolak jenis yang tidak diizinkan", async () => {
    const uploader = new Uploader(new MemoryStorageDriver(), { allowed: ["pdf"] });

    await expect(uploader.store(uploaded(PNG, "foto.png"))).rejects.toMatchObject({ status: 415 });
  });

  test("directory tidak valid ditolak", async () => {
    const uploader = new Uploader(new MemoryStorageDriver());

    await expect(
      uploader.store(uploaded(PNG, "foto.png"), { directory: "../luar" }),
    ).rejects.toThrow(/tidak valid/);
  });
});

describe("MemoryStorageDriver", () => {
  test("put/get/exists/delete", async () => {
    const storage = new MemoryStorageDriver();

    await storage.put("a/b.txt", new Uint8Array([1, 2, 3]), { contentType: "text/plain" });
    expect(await storage.exists("a/b.txt")).toBe(true);
    expect(await storage.get("a/b.txt")).toMatchObject({ size: 3, contentType: "text/plain" });

    await storage.delete("a/b.txt");
    expect(await storage.exists("a/b.txt")).toBe(false);
    expect(await storage.get("a/b.txt")).toBeNull();
  });

  test("menolak path traversal", async () => {
    const storage = new MemoryStorageDriver();

    await expect(storage.get("../../etc/passwd")).rejects.toThrow(/tidak valid/);
    await expect(storage.put("/absolut", new Uint8Array([1]))).rejects.toThrow(/tidak valid/);
  });
});

describe("LocalStorageDriver", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "horrra-storage-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test("menulis ke disk dan membaca kembali", async () => {
    const storage = new LocalStorageDriver(dir);

    await storage.put("uploads/2024/01/abc.png", PNG, { contentType: "image/png" });

    expect(await storage.exists("uploads/2024/01/abc.png")).toBe(true);
    const object = await storage.get("uploads/2024/01/abc.png");
    expect(object?.bytes).toEqual(PNG);

    await storage.delete("uploads/2024/01/abc.png");
    expect(await storage.exists("uploads/2024/01/abc.png")).toBe(false);
  });

  test("menolak path traversal dan tidak melempar saat delete file hilang", async () => {
    const storage = new LocalStorageDriver(dir);

    await expect(storage.put("../keluar.png", PNG)).rejects.toThrow(/tidak valid/);
    await expect(storage.get("../../etc/passwd")).rejects.toThrow(/tidak valid/);
    await storage.delete("tidak/ada.png");
  });
});

describe("R2StorageDriver", () => {
  function fakeBucket(mode: "arrayBuffer" | "stream" = "arrayBuffer") {
    const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();

    const bucket: R2BucketLike & { objects: Map<string, unknown> } = {
      objects,
      async put(key, value, options) {
        const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
        objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
        return {};
      },
      async get(key): Promise<R2ObjectBodyLike | null> {
        const stored = objects.get(key) as { bytes: Uint8Array; contentType?: string } | undefined;
        if (!stored) return null;

        if (mode === "stream") {
          return {
            body: new Response(stored.bytes).body as ReadableStream,
            size: stored.bytes.byteLength,
            httpMetadata: { contentType: stored.contentType },
          };
        }

        return {
          arrayBuffer: async () =>
            stored.bytes.buffer.slice(
              stored.bytes.byteOffset,
              stored.bytes.byteOffset + stored.bytes.byteLength,
            ) as ArrayBuffer,
          size: stored.bytes.byteLength,
          httpMetadata: { contentType: stored.contentType },
        };
      },
      async delete(key) {
        objects.delete(key);
      },
      async head(key) {
        return objects.has(key) ? {} : null;
      },
    };

    return bucket;
  }

  test("put/get/exists/delete lewat arrayBuffer", async () => {
    const storage = new R2StorageDriver(fakeBucket("arrayBuffer"));

    await storage.put("uploads/a.png", PNG, { contentType: "image/png" });
    expect(await storage.exists("uploads/a.png")).toBe(true);
    expect(await storage.get("uploads/a.png")).toMatchObject({
      size: PNG.byteLength,
      contentType: "image/png",
    });

    await storage.delete("uploads/a.png");
    expect(await storage.get("uploads/a.png")).toBeNull();
  });

  test("mendukung objek dengan body ReadableStream", async () => {
    const storage = new R2StorageDriver(fakeBucket("stream"));

    await storage.put("uploads/b.png", PNG, { contentType: "image/png" });
    expect((await storage.get("uploads/b.png"))?.bytes).toEqual(PNG);
  });

  test("menolak path traversal", async () => {
    const storage = new R2StorageDriver(fakeBucket());

    await expect(storage.get("../secret")).rejects.toThrow(/tidak valid/);
  });
});

describe("HttpError status", () => {
  test("413 dan 415 memakai class yang sama", () => {
    expect(new HttpError(413, "x").status).toBe(413);
    expect(new HttpError(415, "y").status).toBe(415);
  });
});
