import { toNumberOrNull } from "@/lib/format"

describe("toNumberOrNull", () => {
  it("keeps a real zero rating", () => {
    expect(toNumberOrNull(0)).toBe(0)
  })

  it("passes through normal numeric ratings", () => {
    expect(toNumberOrNull(4.5)).toBe(4.5)
    expect(toNumberOrNull(5)).toBe(5)
  })

  it("returns null for genuinely missing values", () => {
    expect(toNumberOrNull(null)).toBeNull()
    expect(toNumberOrNull(undefined)).toBeNull()
    expect(toNumberOrNull("")).toBeNull()
  })

  it("returns null for unparseable values instead of NaN", () => {
    expect(toNumberOrNull("not a number")).toBeNull()
    expect(toNumberOrNull(NaN)).toBeNull()
  })

  it("parses numeric strings", () => {
    expect(toNumberOrNull("3.7")).toBe(3.7)
    expect(toNumberOrNull("0")).toBe(0)
  })

  it("does not treat a string zero as missing", () => {
    expect(toNumberOrNull("0")).toBe(0)
  })
})

describe("no API route uses a falsy check to decide a rating is absent", () => {
  it("routes use toNumberOrNull for rating", () => {
    const fs = require("fs")
    const path = require("path")
    const routes = [
      path.join(process.cwd(), "src", "app", "api", "businesses", "[id]", "route.ts"),
      path.join(process.cwd(), "src", "app", "api", "leads", "route.ts"),
      path.join(process.cwd(), "src", "app", "api", "business-search", "route.ts"),
    ]
    for (const route of routes) {
      const text = fs.readFileSync(route, "utf8")
      expect(text).toContain("toNumberOrNull(business.rating)")
      expect(text).not.toMatch(/rating \? Number\(/)
    }
  })
})
