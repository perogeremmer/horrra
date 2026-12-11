import { Controller } from "./Controller";
import { Database } from "../../Database/Database";
import { HttpError } from "../../Support/HttpError";
import { UploadedFile } from "../../Support/UploadedFile";
import { Upload, type UploadRow } from "../../Models/Upload";
import { Uploader, sanitizeFileName } from "../../Storage/Uploader";
import type { AuthUser, AppContext } from "../context";

function toPublic(row: UploadRow) {
  return { ...row, url: `/api/uploads/${row.id}` };
}

/**
 * Upload file (image + PDF) dengan validasi magic bytes dan penyimpanan
 * lewat `StorageDriver` (local di Bun, R2 di Workers).
 */
export class UploadController extends Controller {
  #uploader(): Uploader {
    const { config, storage } = this.container;
    return new Uploader(storage, {
      directory: "uploads",
      allowed: config.uploadAllowed,
      maxBytes: config.uploadMaxBytes,
    });
  }

  #user(c: AppContext): AuthUser {
    const user = c.get("user");
    if (!user) throw HttpError.unauthorized("Belum login");
    return user;
  }

  /** POST /api/uploads (multipart, field `file`) */
  store = async (c: AppContext) => {
    const user = this.#user(c);
    const file = await UploadedFile.fromRequest(c, "file");
    const stored = await this.#uploader().store(file);

    try {
      const row = await Upload.create<UploadRow>({
        user_id: Number(user.id),
        path: stored.path,
        original_name: stored.originalName,
        mime: stored.mime,
        size: stored.size,
      });

      return c.json({ data: toPublic(row) }, 201);
    } catch (error) {
      // Jangan tinggalkan file yatim bila pencatatan ke database gagal.
      await this.container.storage.delete(stored.path);
      throw error;
    }
  };

  /** GET /api/uploads */
  index = async (c: AppContext) => {
    const user = this.#user(c);
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const perPage = Math.min(100, Math.max(1, Number(c.req.query("per_page") ?? 15) || 15));
    const offset = (page - 1) * perPage;

    const rows = await Database.raw<UploadRow>(
      "SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      [Number(user.id), perPage, offset],
    );
    const totalRow = await Database.first<{ total: number }>(
      "SELECT COUNT(*) AS total FROM uploads WHERE user_id = ?",
      [Number(user.id)],
    );
    const total = Number(totalRow?.total ?? 0);

    return c.json({
      data: rows.map(toPublic),
      meta: { total, page, perPage, lastPage: Math.max(1, Math.ceil(total / perPage)) },
    });
  };

  /** GET /api/uploads/:id: stream file yang tersimpan. */
  show = async (c: AppContext) => {
    const row = await this.#findOwned(c);
    const object = await this.container.storage.get(row.path);

    if (!object) throw HttpError.notFound("File tidak ada di storage");

    const filename = sanitizeFileName(row.original_name).replace(/[^A-Za-z0-9._-]/g, "_");

    return c.body(object.bytes, 200, {
      "content-type": row.mime,
      "content-length": String(object.size),
      "content-disposition": `inline; filename="${filename}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=0, must-revalidate",
    });
  };

  /** DELETE /api/uploads/:id */
  destroy = async (c: AppContext) => {
    const row = await this.#findOwned(c);

    await this.container.storage.delete(row.path);
    await Upload.delete(row.id);

    return c.json({ data: { id: row.id, deleted: true } });
  };

  /** Ambil upload milik user saat ini (admin boleh akses semua). */
  async #findOwned(c: AppContext): Promise<UploadRow> {
    const user = this.#user(c);
    const id = this.numericParam(c, "id");

    const row = await Upload.find<UploadRow>(id);
    if (!row) throw HttpError.notFound(`Upload dengan id ${id} tidak ditemukan`);

    const isOwner = Number(row.user_id) === Number(user.id);
    if (!isOwner && user.role !== "admin") {
      throw new HttpError(403, "Bukan pemilik file ini");
    }

    return row;
  }
}
