import dns from "node:dns/promises"
import { analyzeWebsite, generateOutreach } from "@/lib/ai"

jest.mock("node:dns/promises", () => ({
  __esModule: true,
  default: { lookup: jest.fn() },
}))

const mockedLookup = dns.lookup as unknown as jest.Mock

const originalFetch = global.fetch

function htmlResponse(body: string, init: ResponseInit = {}) {
  return new Response(body, { status: 200, headers: { "content-type": "text/html" }, ...init })
}

beforeEach(() => {
  mockedLookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }])
  global.fetch = jest.fn().mockResolvedValue(
    htmlResponse(
      "<html><head><title>Acme Cafe</title><meta name='description' content='Best coffee'></head><body>viewport contact us</body></html>"
    )
  ) as unknown as typeof fetch
})

afterAll(() => {
  global.fetch = originalFetch
})

const fetchMock = () => global.fetch as unknown as jest.Mock

describe("website analysis refuses unsafe targets", () => {
  it.each([
    ["http://localhost:3002/api/leads", "loopback"],
    ["http://127.0.0.1/admin", "loopback"],
    ["http://169.254.169.254/latest/meta-data/", "cloud metadata"],
    ["http://10.0.0.5/internal", "private range"],
    ["http://192.168.1.1/router", "private range"],
    ["http://172.16.0.1/internal", "private range"],
    ["http://[::1]/internal", "ipv6 loopback"],
    ["http://[::ffff:127.0.0.1]/internal", "ipv4-mapped loopback"],
    ["http://[::ffff:169.254.169.254]/latest/", "ipv4-mapped cloud metadata"],
    ["http://internal.service.local/admin", "internal hostname"],
  ])("does not fetch %s (%s)", async (url) => {
    const result = await analyzeWebsite(url)

    expect(fetchMock()).not.toHaveBeenCalled()
    expect(result.score).toBe(0)
    expect(result.opportunities).toEqual(["Website could not be analyzed"])
  })

  it.each([
    ["file:///etc/passwd"],
    ["ftp://example.com/x"],
    ["gopher://example.com/"],
    ["not a url"],
  ])("rejects non-http scheme %s", async (url) => {
    const result = await analyzeWebsite(url)
    expect(fetchMock()).not.toHaveBeenCalled()
    expect(result.score).toBe(0)
  })

  it("rejects a public hostname that resolves to a private address", async () => {
    mockedLookup.mockResolvedValue([{ address: "169.254.169.254", family: 4 }])

    const result = await analyzeWebsite("https://sneaky.example.com/")

    expect(fetchMock()).not.toHaveBeenCalled()
    expect(result.score).toBe(0)
  })

  it("rejects when any resolved address is private", async () => {
    mockedLookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.1.2.3", family: 4 },
    ])

    await analyzeWebsite("https://mixed.example.com/")
    expect(fetchMock()).not.toHaveBeenCalled()
  })

  it("does not follow a redirect into a private address", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/" } })
    ) as unknown as typeof fetch

    const result = await analyzeWebsite("https://public-site.example.com/")

    expect(result.score).toBe(0)
    expect(fetchMock()).toHaveBeenCalledTimes(1)
  })

  it("follows a safe redirect to another public host", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "https://www.newsite.example.com/" } }))
      .mockResolvedValueOnce(htmlResponse("<html><head><title>New Site</title></head><body>viewport</body></html>")) as unknown as typeof fetch

    const result = await analyzeWebsite("https://oldsite.example.com/")

    expect(fetchMock()).toHaveBeenCalledTimes(2)
    expect(result.title).toBe("New Site")
    expect(result.hasHttps).toBe(true)
  })
})

describe("website analysis of a legitimate site", () => {
  it("reads the title, description and signals", async () => {
    const result = await analyzeWebsite("https://www.acme.example.com")

    expect(result.title).toBe("Acme Cafe")
    expect(result.description).toBe("Best coffee")
    expect(result.hasHttps).toBe(true)
    expect(result.hasMobileResponsive).toBe(true)
    expect(result.hasContactInfo).toBe(true)
    expect(result.hasBooking).toBe(false)
    expect(result.hasSocialLinks).toBe(false)
    expect(result.score).toBeGreaterThan(0)
  })

  it("scores an http site below an identical https site", async () => {
    const https = await analyzeWebsite("https://acme.example.com")
    const http = await analyzeWebsite("http://acme.example.com")
    expect(http.score).toBeLessThan(https.score)
    expect(http.hasHttps).toBe(false)
  })

  it("stops reading after the size cap", async () => {
    const huge = "x".repeat(2_000_000)
    global.fetch = jest.fn().mockResolvedValue(htmlResponse(huge)) as unknown as typeof fetch

    const result = await analyzeWebsite("https://huge.example.com/")

    expect(result.title).toBeNull()
    expect(result.score).toBeGreaterThanOrEqual(0)
  })

  it("returns a safe result when the request fails", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch

    const result = await analyzeWebsite("https://broken.example.com/")
    expect(result.score).toBe(0)
    expect(result.opportunities).toEqual(["Website could not be analyzed"])
  })
})

describe("skill extraction", () => {
  const { extractSkillsFromText } = require("@/lib/ai")

  it("matches skills as whole words", async () => {
    const found = await extractSkillsFromText("I build sites with React and TypeScript daily")
    expect(found).toEqual(expect.arrayContaining(["react", "typescript"]))
  })

  it("does not match skills inside unrelated words", async () => {
    expect(await extractSkillsFromText("The reaction was reactive")).not.toContain("react")
    expect(await extractSkillsFromText("a graphical design")).not.toContain("django")
  })

  it("handles compound and dotted skill names", async () => {
    expect(await extractSkillsFromText("next.js and node.js expert")).toEqual(
      expect.arrayContaining(["next.js", "node.js"])
    )
  })

  it("does not split multi-word skills at a partial match", async () => {
    const found = await extractSkillsFromText("I do UI design, UX design and brand identity work")
    expect(found).toEqual(expect.arrayContaining(["ui design", "ux design", "brand identity"]))
  })

  it("returns nothing for unrelated text", async () => {
    expect(await extractSkillsFromText("baking sourdough bread")).toEqual([])
  })
})

describe("outreach copy", () => {
  const base = {
    businessName: "Acme Cafe",
    businessCategory: "Cafe",
    businessCity: "Dhaka",
    businessWebsite: null,
    recommendedService: "Local SEO",
    freelancerName: "Sam",
    freelancerHeadline: "Web developer",
    freelancerSkills: ["SEO"],
    freelancerPortfolioUrl: null,
    evidence: ["No website", "Low rating"],
    suggestedPitch: null,
  }

  it("never leaves an unresolved placeholder in the message", async () => {
    const result = await generateOutreach(base)
    expect(result.subject).not.toMatch(/\{|\}/)
    expect(result.body).not.toMatch(/\{|\}/)
  })

  it("uses a well-formed question in the SEO template", async () => {
    const result = await generateOutreach(base)
    expect(result.body).toContain("Would that be useful?")
    expect(result.body).not.toContain(". interested?")
  })

  it("substitutes fallbacks for missing profile data", async () => {
    const result = await generateOutreach({
      ...base,
      freelancerHeadline: null,
      businessCategory: null,
      businessCity: null,
    })
    expect(result.body).toContain("freelance professional")
    expect(result.body).toContain("your area")
  })

  it("records the claims behind the message", async () => {
    const result = await generateOutreach(base)
    expect(result.claims[0]).toContain("Local SEO")
    expect(result.claims.some((c) => c.startsWith("Evidence:"))).toBe(true)
  })
})
