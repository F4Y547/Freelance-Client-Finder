jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getScore } from "@/app/api/leads/[id]/score/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })
const req = () => new Request("http://localhost/api")

const REAL_BREAKDOWN = {
  serviceRelevance: 24,
  businessNeedSignals: 16,
  contactability: 12,
  businessQuality: 7,
  locationFit: 10,
  websiteSignals: 8,
  dataFreshness: 5,
  total: 82,
}

async function seedLead(
  business: { name?: string; email?: string | null; phone?: string | null; website?: string | null },
  breakdown: Record<string, unknown> = REAL_BREAKDOWN
) {
  const user = await createUser(`score-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.upsert({
    where: { id: "score-provider" },
    update: {},
    create: { id: "score-provider", name: "Score" },
  })
  const row = await db.business.create({
    data: {
      name: business.name ?? "Acme",
      email: business.email ?? null,
      phone: business.phone ?? null,
      website: business.website ?? null,
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  const profile = await db.freelancerProfile.findUniqueOrThrow({ where: { userId: user.id } })
  const opportunity = await db.opportunity.create({
    data: {
      businessId: row.id,
      profileId: profile.id,
      type: "SCORING",
      confidence: 0.82,
      score: Number(breakdown.total ?? 0),
      scoreBreakdown: JSON.stringify(breakdown),
      recommendedService: "Website Redesign",
      suggestedPitch: "A better site for Acme",
    },
  })
  const lead = await db.lead.create({
    data: { userId: user.id, businessId: row.id, opportunityId: opportunity.id },
  })
  const fresh = await db.lead.findUniqueOrThrow({ where: { id: lead.id }, include: { opportunity: true } })
  return { user, lead: fresh }
}

describe("score breakdown reflects the real scoring factors", () => {
  it("reports every factor the scorer actually produces", async () => {
    const { lead } = await seedLead({})
    const res = await getScore(req(), byId(lead.id))
    expect(res.status).toBe(200)

    const body = await res.json()
    const keys = body.factors.map((f: { key: string }) => f.key)
    expect(keys).toEqual([
      "serviceRelevance",
      "businessNeedSignals",
      "contactability",
      "businessQuality",
      "locationFit",
      "websiteSignals",
      "dataFreshness",
    ])
  })

  it("shows the stored values and correct percentages, not zeros", async () => {
    const { lead } = await seedLead({})
    const body = await (await getScore(req(), byId(lead.id))).json()

    const byKey = Object.fromEntries(
      body.factors.map((f: { key: string }) => [f.key, f])
    ) as Record<string, { score: number; max: number; percentage: number }>

    expect(byKey.serviceRelevance.score).toBe(24)
    expect(byKey.serviceRelevance.max).toBe(30)
    expect(byKey.serviceRelevance.percentage).toBe(80)
    expect(byKey.dataFreshness.percentage).toBe(100)
    expect(body.score).toBe(82)
  })

  it("factor maxima add up to the 100 point scale", async () => {
    const { lead } = await seedLead({})
    const body = await (await getScore(req(), byId(lead.id))).json()
    const total = body.factors.reduce((sum: number, f: { max: number }) => sum + f.max, 0)
    expect(total).toBe(100)
  })

  it("tolerates a corrupt breakdown instead of failing", async () => {
    const { lead } = await seedLead({}, {})
    const res = await getScore(req(), byId(lead.id))
    expect(res.status).toBe(200)
    expect((await res.json()).factors).toHaveLength(7)
  })
})

describe("score tips reflect reality", () => {
  it("does not claim a contactable business has no email", async () => {
    const { lead } = await seedLead({
      email: "hello@acme.test",
      phone: "+1-555-0100",
      website: "https://acme.test",
    })
    const body = await (await getScore(req(), byId(lead.id))).json()

    expect(body.tips.join(" ")).not.toMatch(/no email found/i)
    expect(body.tips.join(" ")).not.toMatch(/no website found/i)
    expect(body.tips.join(" ")).toMatch(/already has a website/i)
  })

  it("flags a business with no website and no email", async () => {
    const { lead } = await seedLead({ email: null, website: null })
    const body = await (await getScore(req(), byId(lead.id))).json()

    expect(body.tips.join(" ")).toMatch(/no website found/i)
    expect(body.tips.join(" ")).toMatch(/no email found/i)
  })

  it("warns when the business is out of the target area", async () => {
    const { lead } = await seedLead(
      {},
      { ...REAL_BREAKDOWN, locationFit: 0, serviceRelevance: 4, contactability: 4 }
    )
    const body = await (await getScore(req(), byId(lead.id))).json()

    expect(body.tips.join(" ")).toMatch(/outside your target area/i)
    expect(body.tips.join(" ")).toMatch(/weak service match/i)
  })

  it("raises no warnings for a strong, contactable lead", async () => {
    const { lead } = await seedLead({
      email: "hi@strong.test",
      phone: "+1-555-0199",
      website: "https://strong.test",
    })
    const body = await (await getScore(req(), byId(lead.id))).json()

    const warnings = body.tips.join(" ")
    expect(warnings).not.toMatch(/no email found/i)
    expect(warnings).not.toMatch(/no website found/i)
    expect(warnings).not.toMatch(/weak service match/i)
    expect(warnings).not.toMatch(/outside your target area/i)
    expect(warnings).not.toMatch(/hard to reach/i)
    expect(warnings).not.toMatch(/low rating/i)
  })
})

describe("score advice is surfaced in the UI", () => {
  const fs = require("fs")
  const path = require("path")
  const page = fs.readFileSync(
    path.join(process.cwd(), "src", "app", "(dashboard)", "leads", "[id]", "page.tsx"),
    "utf8"
  )

  it("fetches the score advice endpoint", () => {
    expect(page).toContain("/api/leads/${params.id}/score")
  })

  it("renders the tips it receives", () => {
    expect(page).toContain("What to consider")
    expect(page).toContain("scoreTips.map")
  })

  it("ignores an unsuccessful response instead of showing empty advice", () => {
    const effect = page.slice(page.indexOf("fetchScoreAdvice"))
    expect(effect).toContain("if (cancelled || !res.ok) return")
  })
})

describe("score access control", () => {
  it("returns 404 for another user's lead", async () => {
    const { lead } = await seedLead({})
    await authAs(await createUser("score-intruder@test.local"))

    expect((await getScore(req(), byId(lead.id))).status).toBe(404)
  })

  it("returns 404 when the lead has no scoring data", async () => {
    const user = await createUser("score-none@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "score-provider" },
      update: {},
      create: { id: "score-provider", name: "Score" },
    })
    const business = await db.business.create({
      data: { name: "No score", providerId: provider.id, providerBusinessId: "p-none" },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await getScore(req(), byId(lead.id))
    expect(res.status).toBe(404)
    expect((await res.json()).error).toMatch(/scoring data/i)
  })

  it("requires auth", async () => {
    const { lead } = await seedLead({})
    const { setToken } = require("./helpers/db")
    setToken("")

    expect((await getScore(req(), byId(lead.id))).status).toBe(401)
  })
})
