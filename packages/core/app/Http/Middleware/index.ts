import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppContainer } from "../../Container";
import type { AppHono } from "../context";
import { HttpError } from "@horrra/core/Support/HttpError";
import { view, viewNames } from "@horrra/core/Views/view";
import { requestId } from "./requestId";
import { session } from "./session";
import { restoreRememberedLogin } from "./rememberMe";
import { csrfProtection } from "../Csrf";
import { requestLogger } from "./logger";
import { securityHeaders } from "./securityHeaders";
import { bodyLimit } from "./bodyLimit";

/**
 * Global middleware registration plus the error/404 handler.
 */
export function registerMiddleware(app: AppHono, container: AppContainer): void {
  const { config } = container;

  app.use(requestId());
  app.use(requestLogger({ enabled: config.env !== "test" }));
  app.use(
    cors({
      // A wildcard origin mirrors the caller and never allows credentials.
      origin: (origin) => {
        if (config.cors.origins.includes("*")) return origin ?? "*";
        return config.cors.origins.includes(origin) ? origin : "";
      },
      credentials: config.cors.credentials,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        "X-Api-Token",
        "X-Csrf-Token",
      ],
      exposeHeaders: ["X-Request-Id", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"],
      maxAge: config.cors.maxAgeSeconds,
    }),
  );
  app.use(bodyLimit({ maxBytes: config.maxBodyBytes }));
  if (config.securityHeaders) app.use(securityHeaders(config));
  app.use(session(container));
  app.use(restoreRememberedLogin(container));
  // The API uses JWT/tokens, so CSRF only applies to cookie based routes.
  app.use(csrfProtection({ exempt: (c) => c.req.path.startsWith("/api") }));

  app.onError((error, c) => {
    // An API-only project registers no templates, so every response is JSON.
    const isApi = c.req.path.startsWith("/api") || viewNames().length === 0;

    if (error instanceof HttpError) {
      const payload = {
        error: {
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      };
      return isApi
        ? c.json(payload, error.status as ContentfulStatusCode)
        : c.html(
            view("errors/500.eta", {
              title: `${error.status} - ${error.message}`,
              appName: config.name,
              env: config.env,
              status: error.status,
              message: error.message,
            }),
            error.status as ContentfulStatusCode,
          );
    }

    console.error(`[error] ${c.req.method} ${c.req.path}`, error);
    const message = "Internal Server Error";

    if (isApi) {
      return c.json(
        {
          error: {
            message,
            ...(config.debug && error instanceof Error
              ? { stack: error.stack, name: error.name }
              : {}),
          },
        },
        500,
      );
    }

    return c.html(
      view("errors/500.eta", {
        title: message,
        appName: config.name,
        env: config.env,
        status: 500,
        message: config.debug && error instanceof Error ? error.message : message,
      }),
      500,
    );
  });

  app.notFound((c) => {
    const path = c.req.path;
    if (path.startsWith("/api") || viewNames().length === 0) {
      return c.json({ error: { message: `Route ${path} not found` } }, 404);
    }
    return c.html(
      view("errors/404.eta", {
        title: "404 - Not Found",
        appName: config.name,
        env: config.env,
        path,
      }),
      404,
    );
  });
}
