import { getJwtSecret } from "@/lib/jwt"

const ORIGINAL = process.env.JWT_SECRET

afterEach(() => {
  process.env.JWT_SECRET = ORIGINAL
})

describe("getJwtSecret", () => {
  it("returns the configured secret", () => {
    process.env.JWT_SECRET = "a-perfectly-fine-long-random-value"
    expect(Buffer.from(getJwtSecret())).toEqual(Buffer.from("a-perfectly-fine-long-random-value"))
  })

  it("honours a rotated secret instead of serving a stale cache", () => {
    process.env.JWT_SECRET = "first-rotated-secret-value"
    const first = getJwtSecret()
    process.env.JWT_SECRET = "second-rotated-secret-value"
    const second = getJwtSecret()
    expect(Buffer.from(second)).toEqual(Buffer.from("second-rotated-secret-value"))
    expect(second).not.toBe(first)
  })

  it("throws when JWT_SECRET is missing", () => {
    delete process.env.JWT_SECRET
    expect(() => getJwtSecret()).toThrow(/not set/)
  })

  it("throws when JWT_SECRET is blank", () => {
    process.env.JWT_SECRET = "   "
    expect(() => getJwtSecret()).toThrow(/not set/)
  })

  it.each([
    "your-jwt-secret-change-in-production",
    "your-secret-here",
    "changeme",
    "change-me",
    "placeholder",
  ])("rejects the template placeholder %s", (value) => {
    process.env.JWT_SECRET = value
    expect(() => getJwtSecret()).toThrow(/template placeholder/)
  })

  it("still accepts the route-test secret", () => {
    process.env.JWT_SECRET = "test-secret-for-route-tests"
    expect(getJwtSecret()).toBeInstanceOf(Uint8Array)
  })
})
