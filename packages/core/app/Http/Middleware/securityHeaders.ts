import { createMiddleware } from "hono/factory";
import type { AppConfig } from "@horrra/core/Support/config";
import type { AppEnv } from "../context";

const HTML_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
].join("; ");

const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";

/**
 * Baseline security headers.
 *
 * JSON responses get a locked down policy, HTML pages get a policy that still
 * allows the inline styles the starter templates use. HSTS is only sent when
 * the request arrived over HTTPS or the app runs in production, since sending
 * it on localhost would pin the browser to HTTPS for months.
 */
export const securityHeaders = (config: AppConfig) =>
  createMiddleware<AppEnv>(async (c, next) => {
    await next();

    const headers = c.res.headers;
    const isApi = c.req.path.startsWith("/api");
    const secure = config.env === "production" || c.req.url.startsWith("https://");

    headers.set("x-content-type-options", "nosniff");
    headers.set("x-frame-options", "DENY");
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
    headers.set("cross-origin-opener-policy", "same-origin");
    headers.set(
      "permissions-policy",
      "camera=(), microphone=(), geolocation=(), payment=()",
    );
    headers.set(
      "content-security-policy",
      isApi ? API_CONTENT_SECURITY_POLICY : HTML_CONTENT_SECURITY_POLICY,
    );

    if (secure) {
      headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
    }
  });
