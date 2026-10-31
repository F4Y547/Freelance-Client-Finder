jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as generateOutreach } from "@/app/api/outreach/generate/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

async function makeLead(userId: string, campaignId?: string) {
  const provider = await db.businessProvider.upsert({
    where: { id: "gen-provider" },
    update: {},
    create: { id: "gen-provider", name: "Generate" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      city: "Dhaka",
      email: `b${Math.random()}@test.local`,
      website: "https://example.test",
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  return db.lead.create({ data: { userId, businessId: business.id, campaignId } })
}

describe("outreach generation", () => {
  it("defaults to english when nothing specifies a language", async () => {
    const user = await createUser("gen-default@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await generateOutreach(post({ leadId: lead.id }))
    expect(res.status).toBe(200)
    expect(((await res.json()).outreach.language as string)).toBe("english")
  })

  it("uses the campaign's configured outreach language", async () => {
    const user = await createUser("gen-campaign@test.local")
    await authAs(user)
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Spanish push", location: "Madrid", radius: 10, outreachLanguage: "spanish" },
    })
    const lead = await makeLead(user.id, campaign.id)

    const res = await generateOutreach(post({ leadId: lead.id }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.outreach.language).toBe("spanish")
    const stored = await db.outreach.findFirstOrThrow({ where: { leadId: lead.id } })
    expect(stored.language).toBe("spanish")
    expect(body.outreach.subject.length).toBeGreaterThan(0)
  })

  it("lets an explicit request language win over the campaign default", async () => {
    const user = await createUser("gen-override@test.local")
    await authAs(user)
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "German push", location: "Berlin", radius: 10, outreachLanguage: "german" },
    })
    const lead = await makeLead(user.id, campaign.id)

    const res = await generateOutreach(post({ leadId: lead.id, language: "french" }))
    expect(((await res.json()).outreach.language as string)).toBe("french")
  })

  it("refuses to generate for another user's lead", async () => {
    const victim = await createUser("gen-victim@test.local")
    const lead = await makeLead(victim.id)
    const attacker = await createUser("gen-attacker@test.local")
    await authAs(attacker)

    const res = await generateOutreach(post({ leadId: lead.id }))
    expect(res.status).toBe(403)
    expect(await db.outreach.count({ where: { leadId: lead.id } })).toBe(0)
  })

  it("rejects an invalid tone", async () => {
    const user = await createUser("gen-tone@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await generateOutreach(post({ leadId: lead.id, tone: "aggressive" }))
    expect(res.status).toBe(400)
  })
})
