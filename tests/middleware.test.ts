import fs from "fs"
import path from "path"
import { NextRequest } from "next/server"
import { SignJWT } from "jose"
import { middleware } from "@/middleware"
import { getJwtSecret } from "@/lib/jwt"

const APP_DIR = path.join(process.cwd(), "src", "app")
const DASHBOARD_DIR = path.join(APP_DIR, "(dashboard)")

function pageRoutes(dir: string, prefix = ""): string[] {
  const routes: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      routes.push(...pageRoutes(full, `${prefix}/${entry.name}`))
    } else if (entry.name === "page.tsx") {
      routes.push(prefix || "/")
    }
  }
  return routes
}

function sampleUrl(route: string): string {
  const segments = route.split("/").filter(Boolean)
  const concrete = segments.map((s) => (s.startsWith("[") ? "sample-id" : s))
  return `/${concrete.join("/")}`
}

function dashboardRoutes(): string[] {
  if (!fs.existsSync(DASHBOARD_DIR)) return []
  return pageRoutes(DASHBOARD_DIR)
}

function request(pathname: string) {
  return new NextRequest(new URL(pathname, "http://localhost:3000"))
}

describe("dashboard pages are protected by middleware", () => {
  const routes = dashboardRoutes()

  it("finds the dashboard pages on disk", () => {
    expect(routes.length).toBeGreaterThan(5)
    expect(routes).toContain("/dashboard")
  })

  it.each(dashboardRoutes())("redirects anonymous users away from %s", async (route) => {
    const res = await middleware(request(sampleUrl(route)))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toContain("/login")
  })

  it("covers every dashboard page including ones added later", async () => {
    const results = await Promise.all(
      routes.map(async (route) => ({
        route,
        status: (await middleware(request(sampleUrl(route)))).status,
      }))
    )
    expect(results.filter((r) => r.status !== 307)).toEqual([])
  })
})

describe("public pages stay reachable", () => {
  it.each(["/login", "/register", "/forgot-password", "/reset-password"])("allows %s without a token", async (route) => {
    const res = await middleware(request(route))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })
})

describe("api routes require a session", () => {
  it.each([
    "/api/leads",
    "/api/campaigns",
    "/api/email-accounts",
    "/api/billing",
    "/api/settings",
    "/api/admin/audit",
  ])("rejects %s without a token", async (route) => {
    const res = await middleware(request(route))
    expect(res.status).toBe(401)
  })

  it.each(["/api/auth/login", "/api/auth/register", "/api/auth/me", "/api/unsubscribe"])(
    "allows %s without a token",
    async (route) => {
      const res = await middleware(request(route))
      expect(res.status).toBe(200)
    }
  )
})

describe("session version enforcement", () => {
  async function mintSessionToken(payload: Record<string, unknown>): Promise<string> {
    return new SignJWT(payload)
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(getJwtSecret())
  }

  function requestWithCookie(pathname: string, token: string) {
    return new NextRequest(new URL(pathname, "http://localhost:3000"), {
      headers: { cookie: `token=${token}` },
    })
  }

  it("accepts an api request carrying a valid session token", async () => {
    const token = await mintSessionToken({ id: "user-1", email: "a@b.test", ver: 0 })
    const res = await middleware(requestWithCookie("/api/leads", token))
    expect(res.status).toBe(200)
  })

  it("rejects an api request whose token lacks the version claim", async () => {
    const token = await mintSessionToken({ id: "user-1", email: "a@b.test" })
    const res = await middleware(requestWithCookie("/api/leads", token))
    expect(res.status).toBe(401)
  })

  it("sends a legacy version-less dashboard session to login and clears the cookie", async () => {
    const token = await mintSessionToken({ id: "user-1", email: "a@b.test" })
    const res = await middleware(requestWithCookie("/dashboard", token))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toContain("/login")
    expect(res.cookies.get("token")).toBeTruthy()
  })

  it("keeps a valid dashboard session on the page", async () => {
    const token = await mintSessionToken({ id: "user-1", email: "a@b.test", ver: 3 })
    const res = await middleware(requestWithCookie("/dashboard", token))
    expect(res.status).toBe(200)
  })
})

describe("rate limiting", () => {
  it("does not lock out every user through a shared login bucket", async () => {
    // With no trusted proxy there is no reliable client identity. The
    // authoritative limiter is DB-backed in the auth route handlers; middleware
    // must never apply a global counter to credential endpoints.
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) statuses.push((await middleware(request("/api/auth/login"))).status)
    expect(statuses).not.toContain(429)
  })

  it("limits login attempts when a trusted proxy supplies the client IP", async () => {
    const previous = process.env.TRUSTED_PROXY
    process.env.TRUSTED_PROXY = "1"
    try {
      const statuses: number[] = []
      for (let i = 0; i < 12; i++) {
        const req = new NextRequest(new URL("/api/auth/login", "http://localhost:3000"), {
          headers: { "cf-connecting-ip": "203.0.113.7" },
        })
        statuses.push((await middleware(req)).status)
      }
      expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0)
    } finally {
      if (previous === undefined) delete process.env.TRUSTED_PROXY
      else process.env.TRUSTED_PROXY = previous
    }
  })

  it("rate limits api traffic", async () => {
    const statuses: number[] = []
    for (let i = 0; i < 110; i++) statuses.push((await middleware(request("/api/leads"))).status)
    expect(statuses).toContain(429)
  })
})

describe("host split between landing and app", () => {
  function hostRequest(pathname: string, host: string, init?: { method?: string; search?: string }) {
    return new NextRequest(new URL(pathname + (init?.search ?? ""), `https://${host}`), {
      method: init?.method ?? "GET",
      headers: { host },
    })
  }

  it.each(["clientfinder.online", "www.clientfinder.online"])("serves / on %s without redirecting", async (host) => {
    const res = await middleware(hostRequest("/", host))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it.each(["/login", "/register", "/forgot-password", "/dashboard", "/find-clients"])(
    "sends %s on the landing host to the app host",
    async (route) => {
      const res = await middleware(hostRequest(route, "clientfinder.online"))
      expect(res.status).toBe(307)
      expect(res.headers.get("location")).toBe(`https://app.clientfinder.online${route}`)
    }
  )

  it("preserves the query string when crossing hosts", async () => {
    const res = await middleware(hostRequest("/find-clients", "clientfinder.online", { search: "?kw=cafe" }))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("https://app.clientfinder.online/find-clients?kw=cafe")
  })

  it("redirects api posts on the landing host with method-preserving 307", async () => {
    // register's strict bucket is still under the 10/min limit in this file
    // (login's was already drained by the rate-limiting suite above).
    const res = await middleware(hostRequest("/api/auth/register", "clientfinder.online", { method: "POST" }))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("https://app.clientfinder.online/api/auth/register")
  })

  it("serves landing-host static assets instead of redirecting them", async () => {
    const res = await middleware(hostRequest("/images/hero.png", "clientfinder.online"))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it.each(["/terms", "/privacy"])("serves the legal page %s on the landing host", async (route) => {
    const res = await middleware(hostRequest(route, "clientfinder.online"))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it("still hands other landing-host pages to the app host", async () => {
    const res = await middleware(hostRequest("/unsubscribe", "clientfinder.online"))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("https://app.clientfinder.online/unsubscribe")
  })

  it("treats www as a landing host", async () => {
    const res = await middleware(hostRequest("/dashboard", "www.clientfinder.online"))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("https://app.clientfinder.online/dashboard")
  })

  it("keeps the app host root public for anonymous visitors", async () => {
    const res = await middleware(hostRequest("/", "app.clientfinder.online"))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it("sends a signed-in app host visitor to the dashboard", async () => {
    const token = await new SignJWT({ id: "user-1", email: "a@b.test", ver: 0 })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(getJwtSecret())
    const req = new NextRequest(new URL("/", "https://app.clientfinder.online"), {
      headers: { cookie: `token=${token}` },
    })
    const res = await middleware(req)
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toContain("/dashboard")
  })

  it("lets the app host serve its auth pages without crossing hosts", async () => {
    const res = await middleware(hostRequest("/login", "app.clientfinder.online"))
    expect(res.status).toBe(200)
    expect(res.headers.get("location")).toBeNull()
  })

  it("protects dashboard pages on the app host as before", async () => {
    const res = await middleware(hostRequest("/dashboard", "app.clientfinder.online"))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toBe("https://app.clientfinder.online/login")
  })

  it("treats hosts without a host header (unit-test requests) as the app host", async () => {
    const res = await middleware(request("/dashboard"))
    expect(res.status).toBe(307)
    expect(res.headers.get("location")).toContain("/login")
  })
})
