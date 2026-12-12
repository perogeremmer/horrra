import type { z } from "zod";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { AppContext } from "./context";

/**
 * 422 with a list of messages per field.
 *
 * Response shape (used by every endpoint):
 *   {
 *     error: {
 *       message: "Invalid data",
 *       details: { fields: { "email": ["Invalid email"] } }
 *     }
 *   }
 */
export class ValidationError extends HttpError {
  constructor(
    readonly fields: Record<string, string[]>,
    message = "Invalid data",
  ) {
    super(422, message, { fields });
    this.name = "ValidationError";
  }
}

/** Turn Zod issues into a field -> messages map. */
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
 * Form request: validate input with a Zod schema and a single error shape.
 *
 *   const createUser = formRequest(createUserSchema, "Invalid user data");
 *   const data = await createUser.validate(c);
 *
 * Deliberately thin: the schema stays Zod, so there is no new DSL to learn.
 */
export class FormRequest<TSchema extends z.ZodTypeAny> {
  constructor(
    private readonly schema: TSchema,
    private readonly message = "Invalid data",
  ) {}

  /** Validate a JSON body. A body that is not JSON counts as a validation failure. */
  async validate(c: AppContext): Promise<z.infer<TSchema>> {
    const payload = await readPayload(c);
    const parsed = this.schema.safeParse(payload);

    if (!parsed.success) {
      throw new ValidationError(issuesToFields(parsed.error.issues), this.message);
    }

    return parsed.data;
  }

  /**
   * Validate a body that may be absent (for example an optional logout
   * payload). An empty body returns null instead of failing.
   */
  async validateOptional(c: AppContext): Promise<z.infer<TSchema> | null> {
    const payload = await readPayload(c);
    if (payload === null || payload === undefined) return null;

    const parsed = this.schema.safeParse(payload);

    if (!parsed.success) {
      throw new ValidationError(issuesToFields(parsed.error.issues), this.message);
    }

    return parsed.data;
  }

  /** Validate the query string (all values are strings, so use `z.coerce`). */
  async validateQuery(c: AppContext): Promise<z.infer<TSchema>> {
    const parsed = this.schema.safeParse(c.req.query());

    if (!parsed.success) {
      throw new ValidationError(issuesToFields(parsed.error.issues), this.message);
    }

    return parsed.data;
  }
}

/** Read a JSON or form encoded body, so HTML forms and APIs share one path. */
async function readPayload(c: AppContext): Promise<unknown> {
  const contentType = c.req.header("content-type") ?? "";

  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const parsed = await c.req.parseBody().catch(() => null);
    if (parsed === null) return null;

    // Drop File values: a JSON schema does not model them.
    return Object.fromEntries(
      Object.entries(parsed).filter(([, value]) => typeof value === "string"),
    );
  }

  return c.req.json().catch(() => null);
}

export function formRequest<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  message?: string,
): FormRequest<TSchema> {
  return new FormRequest(schema, message);
}
