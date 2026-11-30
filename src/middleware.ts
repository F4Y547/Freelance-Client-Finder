import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { jwtVerify } from "jose"
import { getJwtSecret } from "@/lib/jwt"
import { APP_ORIGIN, LANDING_HOSTS, VERCEL_PREVIEW_HOST } from "@/lib/site"

const JWT_SECRET = getJwtSecret()

const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/reset-password", "/api/auth/login", "/api/auth/register", "/api/auth/me", "/api/unsubscribe"]

const WEBHOOK_PATHS = ["/api/webhooks/"]

// Legal pages belong on the marketing host next to the landing page; every
// other path still crosses to the app host.
const LANDING_PUBLIC_PATHS = ["/", "/terms", "/privacy", "/refund"]

const DASHBOARD_PATHS = [
  "/dashboard",
  "/find-clients",
  "/leads",
  "/campaigns",
  "/outreach",
  "/pipeline",
  "/analytics",
  "/profile",
  "/settings",
  "/admin",
  "/email-accounts",
  "/billing",
  "/notifications",
]

function isDashboardPath(pathname: string): boolean {
  if (pathname.startsWith("/(dashboard)")) return true
  return DASHBOARD_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/**
 * The root domain is the public landing page; everything interactive lives on
 * the app host. Only the exact hostnames from LANDING_HOSTS are treated as the
 * landing host — localhost and any other host keep full app behaviour, so
 * development and tests are unaffected. The Host header arrives verbatim
 * through cloudflared, so it cannot be forged by a browser the way
 * X-Forwarded-Host could.
 */

function requestHost(request: NextRequest): string {
  const raw = request.headers.get("host") || ""
  return raw.split(",")[0].trim().split(":")[0].toLowerCase()
}

function isStaticAsset(pathname: string): boolean {
  // Next's metadata image routes carry no file extension, so a crawler fetching
  // the landing-host og:image must not be bounced to the app host.
  if (
    pathname === "/opengraph-image" ||
    pathname === "/twitter-image" ||
    pathname === "/icon" ||
    pathname === "/apple-icon"
  ) {
    return true
  }
  return pathname.startsWith("/images/") || /\.[a-z0-9]+$/i.test(pathname)
}

const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
const MAX_RATE_LIMIT_ENTRIES = 10000

function checkRateLimit(ip: string, path: string, limit: number): boolean {
  const now = Date.now()
  const key = `${ip}:${path}`
  const entry = rateLimitMap.get(key)

  if (!entry || now > entry.resetAt) {
    if (rateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
      for (const [k, v] of rateLimitMap) {
        if (now > v.resetAt) rateLimitMap.delete(k)
      }
      if (rateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
        const oldest = rateLimitMap.keys().next()
        if (!oldest.done) rateLimitMap.delete(oldest.value)
      }
    }
    rateLimitMap.set(key, { count: 1, resetAt: now + 60000 })
    return true
  }

  entry.count++
  if (entry.count > limit) return false
  return true
}

/**
 * The client can set X-Forwarded-For, so trusting it blindly lets an attacker
 * mint an unlimited number of rate-limit buckets by rotating the header. Only
 * honour it when a trusted proxy is declared — and prefer CF-Connecting-IP,
 * which Cloudflare's edge always overwrites with the real client address,
 * over X-Forwarded-For, which Cloudflare only appends to (leaving the first
 * entry client-controlled).
 */
function clientKey(request: NextRequest): string {
  if (process.env.TRUSTED_PROXY === "1") {
    const cf = request.headers.get("cf-connecting-ip")
    if (cf) return `cf:${cf}`
    // X-Forwarded-For is intentionally NOT used: Cloudflare only appends to it,
    // so the first entry remains client-controlled and can mint unlimited
    // buckets. Only the edge-owned CF-Connecting-IP / X-Real-IP are trusted.
    request.headers.get("x-forwarded-for")
    const realIp = request.headers.get("x-real-ip")
    if (realIp) return `real:${realIp}`
  }
  // No trustworthy identity. Auth endpoints must not use this shared bucket —
  // one client could otherwise lock out every user. Their route handlers use a
  // DB-backed limiter keyed by the targeted account instead.
  return "shared"
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const ip = clientKey(request)
  const hasTrustedIp = ip !== "shared"

  // Credential and reset endpoints get the tight limit: an attacker can drive
  // unbounded login attempts or mail-bomb a victim's inbox otherwise.
  const strictAuthPaths = [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
  ]
  const tokenConsumingReset =
    pathname === "/api/auth/reset-password" && request.method === "POST"

  if (tokenConsumingReset) {
    // A reset token is only good for a few guesses when we know the caller.
    // Without a trusted proxy the route handler's DB-backed limiter applies.
    if (hasTrustedIp && !checkRateLimit(ip, `${pathname}:guess`, 5)) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }
  } else if (strictAuthPaths.includes(pathname)) {
    if (hasTrustedIp && !checkRateLimit(ip, pathname, 10)) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }
  } else if (pathname.startsWith("/api/")) {
    if (!checkRateLimit(ip, pathname, 100)) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }
  }

  // CSRF defence in depth: a state-changing request that declares an Origin
  // must come from this host. SameSite=Lax already blocks cross-site form
  // posts; this also covers clients that ignore SameSite. Webhooks are exempt
  // because their callers are external and signature-verified.
  if (
    ["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/webhooks/") &&
    !pathname.startsWith("/api/auth/oauth/")
  ) {
    const origin = request.headers.get("origin")
    if (origin) {
      try {
        const originHost = new URL(origin).host
        const targetHost = request.headers.get("host") || request.nextUrl.host
        if (originHost !== targetHost) {
          return NextResponse.json({ error: "Invalid origin" }, { status: 403 })
        }
      } catch {
        return NextResponse.json({ error: "Invalid origin" }, { status: 403 })
      }
    }
  }

  // Host split: the root host only serves the landing page (plus its static
  // assets) and hands every other path to the app host. 307 preserves method
  // and body, so even POST /api/... round-trips correctly. On the app host the
  // root is public for anonymous visitors and sends signed-in users to the dashboard.
  // Apple Pay / domain verification fetches this file directly. Never redirect
  // it between the landing and app hosts.
  if (pathname.startsWith("/.well-known/")) {
    return NextResponse.next()
  }

  const host = requestHost(request)
  // A preview deployment is self-contained: serve its pages and APIs locally.
  if (VERCEL_PREVIEW_HOST && host === VERCEL_PREVIEW_HOST) {
    return NextResponse.next()
  }
  if (LANDING_HOSTS.has(host)) {
    if (LANDING_PUBLIC_PATHS.includes(pathname) || isStaticAsset(pathname)) {
      return NextResponse.next()
    }
    return NextResponse.redirect(new URL(pathname + request.nextUrl.search, APP_ORIGIN), 307)
  }
  // The app host root is a public product page for anonymous visitors (it also
  // serves Paddle's domain review). Signed-in users still go to the dashboard.
  if (pathname === "/" && request.cookies.get("token")?.value) {
    return NextResponse.redirect(new URL("/dashboard", request.url), 307)
  }

  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/auth/") && !WEBHOOK_PATHS.some((p) => pathname.startsWith(p))) {
    const token = request.cookies.get("token")?.value
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    try {
      const { payload } = await jwtVerify(token, JWT_SECRET)
      // Session tokens always carry the tokenVersion claim. A signature-valid
      // token without it predates session revocation; rejecting it here keeps
      // middleware consistent with /api/auth/me instead of letting the
      // request through only for every handler to 401 it again.
      if (typeof payload.ver !== "number") throw new Error("missing session version")
      return NextResponse.next()
    } catch {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 })
    }
  }

  if (isDashboardPath(pathname)) {
    const token = request.cookies.get("token")?.value
    if (!token) {
      return NextResponse.redirect(new URL("/login", request.url))
    }
    try {
      const { payload } = await jwtVerify(token, JWT_SECRET)
      if (typeof payload.ver !== "number") throw new Error("missing session version")
      return NextResponse.next()
    } catch {
      const response = NextResponse.redirect(new URL("/login", request.url))
      response.cookies.delete("token")
      return response
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|public/).*)",
  ],
}
