import type { z } from "zod";
import { HttpError } from "../Support/HttpError";
import type { AppContext } from "./context";

/**
 * 422 dengan daftar pesan per field.
 *
 * Bentuk response (dipakai semua endpoint):
 *   {
 *     error: {
 *       message: "Data tidak valid",
 *       details: { fields: { "email": ["Email tidak valid"] } }
 *     }
 *   }
 */
export class ValidationError extends HttpError {
  constructor(
    readonly fields: Record<string, string[]>,
    message = "Data tidak valid",
  ) {
    super(422, message, { fields });
    this.name = "ValidationError";
  }
}

/** Ubah issue Zod menjadi map field -> pesan. */
export function issuesToFields(
  issues: { path: (string | number)[]; message: string }[],
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};

  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_";
    const bucket = fields[key] ?? (fields[key] = []);
    bucket.push(issue.message);
  }

  return fields;
}

/**
 * Form request: validasi input dengan skema Zod dan satu bentuk error.
 *
 *   const createUser = formRequest(createUserSchema, "Data user tidak valid");
 *   const data = await createUser.validate(c);
 *
 * Sengaja tipis: skema tetap Zod, jadi tidak ada DSL baru untuk dipelajari.
 */
export class FormRequest<TSchema extends z.ZodTypeAny> {
  constructor(
    private readonly schema: TSchema,
    private readonly message = "Data tidak valid",
  ) {}

  /** Validasi body JSON. Body yang bukan JSON dianggap gagal validasi. */
  async validate(c: AppContext): Promise<z.infer<TSchema>> {
    const payload = await c.req.json().catch(() => null);
    const parsed = this.schema.safeParse(payload);

    if (!parsed.success) {
      throw new ValidationError(issuesToFields(parsed.error.issues), this.message);
    }

    return parsed.data;
  }

  /** Validasi query string (semua nilai string, pakai `z.coerce`). */
  async validateQuery(c: AppContext): Promise<z.infer<TSchema>> {
    const parsed = this.schema.safeParse(c.req.query());

    if (!parsed.success) {
      throw new ValidationError(issuesToFields(parsed.error.issues), this.message);
    }

    return parsed.data;
  }
}

export function formRequest<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  message?: string,
): FormRequest<TSchema> {
  return new FormRequest(schema, message);
}
