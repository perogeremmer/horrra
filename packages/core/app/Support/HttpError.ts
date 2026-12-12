/**
 * Error that is safe to throw from a controller / service.
 * The `onError` middleware turns it into a clean JSON/HTML response.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }

  static notFound(message = "Not Found"): HttpError {
    return new HttpError(404, message);
  }

  static unauthorized(message = "Unauthorized"): HttpError {
    return new HttpError(401, message);
  }

  static unprocessable(message = "Validation failed", details?: unknown): HttpError {
    return new HttpError(422, message, details);
  }
}
