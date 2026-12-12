import { createMiddleware } from "hono/factory";
import { HttpError } from "@horrra/core/Support/HttpError";
import type { AppEnv } from "../context";

export interface BodyLimitOptions {
  maxBytes: number;
  /**
   * Multipart bodies are checked by the upload policy instead, because the
   * limit there is about file size and not about form overhead.
   */
  skipMultipart?: boolean;
}

/** Reject oversized bodies before the handler reads them. */
export const bodyLimit = (options: BodyLimitOptions) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const contentType = c.req.header("content-type") ?? "";
    const isMultipart = contentType.includes("multipart/form-data");

    if (options.skipMultipart !== false && isMultipart) {
      await next();
      return;
    }

    const tooLarge = (receivedBytes: number): never => {
      throw new HttpError(413, `Request body exceeds the ${options.maxBytes} byte limit`, {
        maxBytes: options.maxBytes,
        receivedBytes,
      });
    };

    // Fast path: the client told us the size.
    const declared = Number(c.req.header("content-length") ?? Number.NaN);
    if (Number.isFinite(declared) && declared > options.maxBytes) tooLarge(declared);

    // Fallback for bodies without content-length (streams, test requests).
    // Hono caches the text, so the handler can still parse it afterwards.
    const hasBody = !["GET", "HEAD", "OPTIONS"].includes(c.req.method.toUpperCase());
    if (!Number.isFinite(declared) && hasBody) {
      const text = await c.req.text();
      const size = new TextEncoder().encode(text).length;
      if (size > options.maxBytes) tooLarge(size);
    }

    await next();
  });
