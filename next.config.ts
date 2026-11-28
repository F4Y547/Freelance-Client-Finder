import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const isProd = process.env.NODE_ENV === "production";

/**
 * Baseline CSP.
 * - script-src must allow inline: Next's hydration/flight bootstrap ships as
 *   inline <script> tags. A nonce-based CSP needs middleware plumbing and is a
 *   separate follow-up; 'unsafe-inline' still blocks third-party script loads.
 * - style-src must allow inline: Leaflet positions the map via style attributes.
 * - img-src allows the OpenStreetMap tile CDN; connect-src allows Sentry ingest.
 * - Dev adds 'unsafe-eval' + ws/http sources for Turbopack HMR.
 */
function contentSecurityPolicy(): string {
  const script = isProd ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";
  const connect = isProd
    ? "'self' https://*.sentry.io"
    : "'self' https://*.sentry.io ws: http://localhost:* http://127.0.0.1:*";
  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
    "font-src 'self' data:",
    `connect-src ${connect}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HSTS only in production: a dev server on localhost must not teach the
  // browser to force HTTPS for localhost.
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  // Don't advertise the framework in response headers.
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
});
