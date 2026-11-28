jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as listCampaigns } from "@/app/api/campaigns/route"
import { GET as getCampaign } from "@/app/api/campaigns/[id]/route"
import { GET as campaignAnalytics } from "@/app/api/campaigns/[id]/analytics/route"
import { POST as abTest } from "@/app/api/campaigns/[id]/ab-test/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })
const req = () => new Request("http://localhost/api")

async function signIn() {
  const user = await createUser(`camp-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedLead(
  userId: string,
  campaignId: string | null,
  status = "DRAFT",
  revenue: number | null = null
) {
  // Unique id keeps concurrent seedLead() calls from racing on an upsert
  // against the remote test database.
  const providerId = `camp-provider-${Math.random()}`
  const provider = await db.businessProvider.upsert({
    where: { id: providerId },
    update: {},
    create: { id: providerId, name: "Camp" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  return db.lead.create({ data: { userId, businessId: business.id, campaignId, status, revenue } })
}

describe("campaign metrics reflect real leads", () => {
  it("counts leads assigned to the campaign in the list endpoint", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Active push", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    const empty = await db.campaign.create({
      data: { userId: user.id, name: "Empty push", location: "Dhaka", radius: 10, status: "DRAFT" },
    })

    await seedLead(user.id, campaign.id, "CONTACTED")
    await seedLead(user.id, campaign.id, "WON", 5000)
    await seedLead(user.id, null, "DRAFT")

    const body = await (await listCampaigns(req())).json()
    const withLeads = body.campaigns.find((c: { id: string }) => c.id === campaign.id)
    const withoutLeads = body.campaigns.find((c: { id: string }) => c.id === empty.id)

    expect(withLeads._count.leads).toBe(2)
    // Counts now come from a groupBy rather than an embedded lead array.
    expect(withLeads.leadsByStatus).toEqual({ CONTACTED: 1, WON: 1 })
    expect(withoutLeads._count.leads).toBe(0)
    expect(withoutLeads.leadsByStatus).toEqual({})
  })

  it("returns leads and stats from the campaign detail endpoint", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Detail", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    await seedLead(user.id, campaign.id, "CONTACTED")
    await seedLead(user.id, campaign.id, "REPLIED")
    await seedLead(user.id, campaign.id, "DRAFT")
    await seedLead(user.id, null, "WON", 999)

    const res = await getCampaign(req(), byId(campaign.id))
    expect(res.status).toBe(200)

    const { campaign: data } = await res.json()
    expect(data.leads).toHaveLength(3)
    expect(data.stats).toEqual({ totalLeads: 3, contacted: 2, replied: 1 })
  })

  it("computes analytics from the campaign's actual leads", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Metrics", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })

    const sent = await seedLead(user.id, campaign.id, "CONTACTED")
    const won = await seedLead(user.id, campaign.id, "WON", 2500)
    await seedLead(user.id, campaign.id, "DRAFT")

    await db.outreach.create({ data: { leadId: sent.id, subject: "s1", body: "b", status: "SENT" } })
    await db.outreach.create({
      data: { leadId: sent.id, subject: "s2", body: "b", status: "SENT", repliedAt: new Date() },
    })
    await db.outreach.create({ data: { leadId: won.id, subject: "s3", body: "b", status: "DRAFT" } })

    const res = await campaignAnalytics(req(), byId(campaign.id))
    expect(res.status).toBe(200)

    const data = await res.json()
    expect(data.totalLeads).toBe(3)
    // Contacted is a funnel stage, so the WON lead counts: an exact-match
    // count reported "Won 1 / Contacted 0" while the detail page said 2.
    expect(data.contactedLeads).toBe(2)
    expect(data.wonLeads).toBe(1)
    expect(data.totalOutreach).toBe(3)
    expect(data.sentOutreach).toBe(2)
    expect(data.repliedOutreach).toBe(1)
    expect(data.responseRate).toBe(50)
    expect(data.conversionRate).toBeCloseTo(33.3, 1)
    expect(data.revenue).toBe(2500)
    expect(typeof data.revenue).toBe("number")
  })

  it("ignores another user's leads in analytics", async () => {
    const owner = await createUser("camp-owner@test.local")
    const campaign = await db.campaign.create({
      data: { userId: owner.id, name: "Theirs", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    await seedLead(owner.id, campaign.id, "WON", 7777)
    await authAs(await signIn())

    const res = await campaignAnalytics(req(), byId(campaign.id))
    expect(res.status).toBe(404)
  })

  it("reports zero rather than leaking when a campaign has no leads", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Nothing", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })

    const data = await (await campaignAnalytics(req(), byId(campaign.id))).json()
    expect(data.totalLeads).toBe(0)
    expect(data.conversionRate).toBe(0)
    expect(data.revenue).toBe(0)
    expect(typeof data.revenue).toBe("number")
  })
})

describe("campaign A/B test", () => {
  it("splits leads into two variants", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "AB", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    const leads = await Promise.all(
      Array.from({ length: 4 }, () => seedLead(user.id, campaign.id))
    )

    const res = await abTest(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: leads.map((l) => l.id),
          subjectA: "Subject A",
          bodyA: "Body A",
          subjectB: "Subject B",
          bodyB: "Body B",
        }),
      }),
      byId(campaign.id)
    )

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.created).toBe(4)
    expect(data.variantA + data.variantB).toBe(4)
    expect(await db.outreach.count({ where: { leadId: { in: leads.map((l) => l.id) } } })).toBe(4)
  })

  it("refuses leads that belong to another user", async () => {
    const owner = await createUser("ab-owner@test.local")
    const campaign = await db.campaign.create({
      data: { userId: owner.id, name: "Theirs", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    const lead = await seedLead(owner.id, campaign.id)
    await authAs(await signIn())

    const res = await abTest(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [lead.id], subjectA: "A", subjectB: "B" }),
      }),
      byId(campaign.id)
    )

    expect(res.status).toBe(404)
    expect(await db.outreach.count()).toBe(0)
  })

  it("refuses leads that belong to another campaign", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "AB", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    const otherCampaign = await db.campaign.create({
      data: { userId: user.id, name: "Elsewhere", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })
    const foreignLead = await seedLead(user.id, otherCampaign.id)
    const ownLead = await seedLead(user.id, campaign.id)

    const res = await abTest(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [foreignLead.id, ownLead.id],
          subjectA: "A",
          subjectB: "B",
        }),
      }),
      byId(campaign.id)
    )

    expect(res.status).toBe(404)
    expect(await db.outreach.count()).toBe(0)
  })

  it("validates the request body", async () => {
    const user = await signIn()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "AB", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })

    const res = await abTest(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: [], subjectA: "A", subjectB: "B" }),
      }),
      byId(campaign.id)
    )
    expect(res.status).toBe(400)
  })
})
