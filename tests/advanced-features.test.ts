import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { nextRunDate, processCampaignSchedules } from "@/lib/automation"
import { generateProposal, qualifyLead } from "@/lib/ai"
import { parseProvider, oauthConfigured, pkceChallenge } from "@/lib/oauth"
import { redisRateLimit } from "@/lib/redis"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

describe("campaign scheduling", () => {
  it("computes recurring run dates", () => {
    const from = new Date("2026-11-29T10:00:00.000Z")
    expect(nextRunDate("NONE", from)).toBeNull()
    expect(nextRunDate("DAILY", from)?.toISOString()).toBe("2026-11-30T10:00:00.000Z")
    expect(nextRunDate("WEEKLY", from)?.toISOString()).toBe("2026-12-06T10:00:00.000Z")
    expect(nextRunDate("MONTHLY", from)?.toISOString()).toBe("2026-12-29T10:00:00.000Z")
  })

  it("activates a scheduled recurring campaign and sets its next run", async () => {
    const user = await authAs(await createUser("scheduler@test.local"))
    await db.campaign.create({
      data: {
        userId: user.id,
        name: "Recurring discovery",
        location: "Dhaka",
        radius: 10,
        recurringInterval: "DAILY",
        startDate: new Date(Date.now() - 86_400_000),
      },
    })
    const result = await processCampaignSchedules()
    expect(result.activated).toBe(1)
    const campaign = await db.campaign.findFirstOrThrow({ where: { userId: user.id } })
    expect(campaign.status).toBe("ACTIVE")
    expect(campaign.nextRunAt).not.toBeNull()
  })
})

describe("AI features are honest about their source", () => {
  it("falls back to transparent rules when no AI provider is configured", async () => {
    const result = await qualifyLead({
      businessName: "Acme",
      category: "Cafe",
      score: 84,
      evidence: ["No website found"],
      services: ["Web Design"],
      skills: ["UI Design"],
    })
    expect(result.source).toBe("rules")
    expect(result.verdict).toBe("STRONG_FIT")
    expect(result.reasons).toContain("No website found")
  })

  it("generates a template proposal that says it is a template draft", async () => {
    const proposal = await generateProposal({
      businessName: "Acme",
      category: "Cafe",
      city: "Dhaka",
      service: "Web Design",
      freelancerName: "Sam",
      freelancerHeadline: "Designer",
      evidence: ["No website found"],
      score: 80,
    })
    expect(proposal.source).toBe("template")
    expect(proposal.summary).toContain("template draft")
  })
})

describe("OAuth configuration", () => {
  it("maps provider aliases and does not pretend to be configured", () => {
    expect(parseProvider("gmail")).toBe("GMAIL")
    expect(parseProvider("microsoft")).toBe("OUTLOOK")
    expect(parseProvider("unknown")).toBeNull()
    expect(oauthConfigured("GMAIL")).toBe(false)
    expect(oauthConfigured("OUTLOOK")).toBe(false)
  })

  it("uses S256 PKCE challenges", () => {
    const verifier = "a".repeat(64)
    expect(pkceChallenge(verifier)).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(pkceChallenge(verifier)).not.toBe(verifier)
  })
})

describe("distributed limiter", () => {
  it("denies after the configured count when Redis is available", async () => {
    const unique = `advanced-${Math.random()}`
    const results = [
      await redisRateLimit(`test:${unique}`, 2, 60_000),
      await redisRateLimit(`test:${unique}`, 2, 60_000),
      await redisRateLimit(`test:${unique}`, 2, 60_000),
    ]
    if (results[0] !== null) {
      expect(results).toEqual([true, true, false])
    }
  })
})
