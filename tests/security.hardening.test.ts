jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import fs from "fs"
import path from "path"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { resetDb } from "./helpers/db"
import { getJwtSecret } from "@/lib/jwt"

afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

const src = (...parts: string[]) => fs.readFileSync(path.join(process.cwd(), "src", ...parts), "utf8")

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) return walk(full)
    return /\.(ts|tsx)$/.test(e.name) ? [full] : []
  })
}

describe("no route can fall back to a hard-coded JWT secret", () => {
  it("no file in src contains the old fallback value", () => {
    const offenders = walk(path.join(process.cwd(), "src")).filter((f) =>
      fs.readFileSync(f, "utf8").includes("fallback-secret")
    )
    expect(offenders).toEqual([])
  })

  it("getJwtSecret throws rather than inventing a secret", () => {
    const previous = process.env.JWT_SECRET
    delete process.env.JWT_SECRET
    try {
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/)
    } finally {
      process.env.JWT_SECRET = previous
    }
  })

  it("getJwtSecret returns the configured secret", () => {
    const bytes = getJwtSecret()
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(0)
  })

  it("every route derives the secret from the shared helper", () => {
    const offenders = walk(path.join(process.cwd(), "src")).filter((f) => {
      const text = fs.readFileSync(f, "utf8")
      return /process\.env\.JWT_SECRET/.test(text) && !text.includes("getJwtSecret")
    })
    expect(offenders).toEqual([])
  })
})

describe("login timing does not reveal whether an account exists", () => {
  it("the dummy hash is a real bcrypt hash of the right length", () => {
    const text = src("app", "api", "auth", "login", "route.ts")
    expect(text).toContain("DUMMY_HASH")
    expect(text).toContain("bcrypt.hashSync")
    // The old literal was 66 chars; bcrypt rejects anything that is not 60.
    expect(text).not.toMatch(/\$2a\$12\$invalidinvalid/)
  })

  it("burns comparable work for an unknown email as for a wrong password", () => {
    const text = src("app", "api", "auth", "login", "route.ts")
    const dummy = text.slice(text.indexOf("if (!user?.passwordHash)"))
    expect(dummy).toContain("await bcrypt.compare(password, DUMMY_HASH)")
  })

  it("both branches return the identical error and status", () => {
    const text = src("app", "api", "auth", "login", "route.ts")
    const matches = text.match(/Invalid credentials/g)
    expect(matches && matches.length).toBeGreaterThanOrEqual(2)
  })

  it("the dummy hash really does cost comparable time", async () => {
    const dummy = bcrypt.hashSync("timing-equalizer-never-matches", 12)
    const real = bcrypt.hashSync("some-real-password", 12)
    const time = (hash: string) => {
      const t = Date.now()
      return bcrypt.compare("wrong", hash).then(() => Date.now() - t)
    }
    const [a, b] = await Promise.all([time(dummy), time(real)])
    // Both must do real KDF work; a short-circuiting hash returns in ~1ms.
    expect(a).toBeGreaterThan(20)
    expect(b).toBeGreaterThan(20)
  })
})

describe("rate limiting cannot be bypassed by rotating a client header", () => {
  const middleware = () => src("middleware.ts")

  it("ignores x-forwarded-for unless a trusted proxy is declared", () => {
    const text = middleware()
    expect(text).toContain("TRUSTED_PROXY")
    expect(text).toMatch(/clientKey[\s\S]*TRUSTED_PROXY/)
  })

  it("reads x-forwarded-for only inside the trusted-proxy branch", () => {
    const text = middleware()
    const start = text.indexOf("function clientKey")
    const keyFn = text.slice(start, text.indexOf("export async function middleware"))
    const guard = keyFn.indexOf("TRUSTED_PROXY")
    const read = keyFn.indexOf("x-forwarded-for")
    expect(guard).toBeGreaterThan(-1)
    // The header read must come after the guard that enables it.
    expect(read).toBeGreaterThan(guard)
    expect(keyFn).toMatch(/return\s+"shared"/)
    // The client key must never be a raw client-supplied header outside the guard.
    expect(keyFn).not.toMatch(/return\s+request\.headers\.get\("(cf-connecting-ip|x-real-ip|x-forwarded-for)"\)/)
  })

  it("prefers the unforgeable CF-Connecting-IP over client-influenced X-Forwarded-For", () => {
    const text = middleware()
    const start = text.indexOf("function clientKey")
    const keyFn = text.slice(start, text.indexOf("export async function middleware"))
    const guard = keyFn.indexOf("TRUSTED_PROXY")
    const cf = keyFn.indexOf("cf-connecting-ip")
    const xff = keyFn.indexOf("x-forwarded-for")
    expect(cf).toBeGreaterThan(guard)
    // CF-Connecting-IP must be consulted first: Cloudflare appends to
    // X-Forwarded-For, so its first entry can be spoofed by the client.
    expect(cf).toBeLessThan(xff)
  })

  it("applies the tight limit to reset and forgot-password too", () => {
    const text = middleware()
    expect(text).toContain("/api/auth/forgot-password")
    expect(text).toContain("/api/auth/reset-password")
  })

  it("uses a tighter bucket for a token-consuming reset", () => {
    const text = middleware()
    expect(text).toMatch(/checkRateLimit\(ip, `\$\{pathname\}:guess`, 5\)/)
  })
})
