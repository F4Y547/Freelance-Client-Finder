jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as exportLead } from "@/app/api/leads/[id]/export/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

async function seedLead(fields: { revenue?: number | null; score?: number | null } = {}) {
  const user = await createUser(`exp-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.upsert({
    where: { id: "exp-provider" },
    update: {},
    create: { id: "exp-provider", name: "Exp" },
  })
  const business = await db.business.create({
    data: { name: "Export Biz", providerId: provider.id, providerBusinessId: `exp-${Math.random()}` },
  })
  const lead = await db.lead.create({
    data: {
      userId: user.id,
      businessId: business.id,
      ...(fields.revenue !== undefined ? { revenue: fields.revenue } : {}),
    },
  })
  if (fields.score !== undefined) {
    const profile = await db.freelancerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    })
    const opportunity = await db.opportunity.create({
      data: {
        businessId: business.id,
        profileId: profile.id,
        type: "LEAD",
        confidence: 1,
        score: fields.score,
        recommendedService: "SEO",
      },
    })
    await db.lead.update({ where: { id: lead.id }, data: { opportunityId: opportunity.id } })
  }
  return lead
}

const runExport = (id: string) =>
  exportLead(new Request("http://localhost/api"), { params: Promise.resolve({ id }) })

const bodyOf = async (id: string) => {
  const res = await runExport(id)
  expect(res.status).toBe(200)
  return res.text()
}

const lineFor = (body: string, label: string) =>
  body.split("\n").find((line) => line.startsWith(label)) ?? ""

describe("lead export reports real zero values instead of N/A", () => {
  it("shows a zero revenue as $0", async () => {
    const lead = await seedLead({ revenue: 0 })
    expect(lineFor(await bodyOf(lead.id), "Revenue:")).toBe("Revenue: $0")
  })

  it("shows a zero score as 0", async () => {
    const lead = await seedLead({ score: 0 })
    expect(lineFor(await bodyOf(lead.id), "Score:")).toBe("Score: 0")
  })

  it("still shows N/A when revenue is genuinely absent", async () => {
    const lead = await seedLead({ revenue: null })
    expect(lineFor(await bodyOf(lead.id), "Revenue:")).toBe("Revenue: N/A")
  })

  it("still shows N/A when there is no opportunity score", async () => {
    const lead = await seedLead({ score: null })
    expect(lineFor(await bodyOf(lead.id), "Score:")).toBe("Score: N/A")
  })

  it("keeps the currency prefix on a normal revenue", async () => {
    const lead = await seedLead({ revenue: 2500 })
    expect(lineFor(await bodyOf(lead.id), "Revenue:")).toBe("Revenue: $2500")
  })

  it("keeps a normal score", async () => {
    const lead = await seedLead({ score: 72.5 })
    expect(lineFor(await bodyOf(lead.id), "Score:")).toBe("Score: 72.5")
  })
})
