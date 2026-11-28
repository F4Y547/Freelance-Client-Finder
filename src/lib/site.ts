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

// Vercel preview deployments have an unpredictable hostname. Treat the
// deployment's own host as a landing host so `/` renders the marketing page
// there instead of redirecting to the app host.
const vercelPreviewHost =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? process.env.VERCEL_URL.split(":")[0]
    : null

export const LANDING_HOSTS = new Set(
  ["clientfinder.online", "www.clientfinder.online", ...(vercelPreviewHost ? [vercelPreviewHost] : [])]
)
