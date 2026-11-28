/**
 * Single source of truth for the two-origin split:
 *   clientfinder.online (+ www) → public landing page
 *   app.clientfinder.online     → auth pages + dashboard
 *
 * Both origins are served by the same Next.js instance through one Cloudflare
 * Tunnel; middleware branches on the request Host header (cloudflared's
 * httpHostHeader default rewrites nothing, and browsers cannot forge Host).
 */
export const APP_ORIGIN = "https://app.clientfinder.online"

export const LANDING_ORIGIN = "https://clientfinder.online"

// Vercel preview deployments have an unpredictable hostname. They serve both
// the marketing page and the app/API from one deployment, so they must not be
// treated as a landing-only host (which redirects every non-public path to the
// production app origin).
export const VERCEL_PREVIEW_HOST =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? process.env.VERCEL_URL.split(":")[0]
    : null

export const LANDING_HOSTS = new Set(["clientfinder.online", "www.clientfinder.online"])
