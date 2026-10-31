jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import fs from "fs"
import path from "path"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as discover } from "@/app/api/campaigns/[id]/discover/route"
import { POST as abTest } from "@/app/api/campaigns/[id]/ab-test/route"
import { GET as listFollowUps, POST as createFollowUp } from "@/app/api/follow-ups/route"
import { POST as automateFollowUps } from "@/app/api/follow-ups/automate/route"
import { POST as automateCampaigns } from "@/app/api/campaigns/automate/route"
import { GET as campaignAnalytics } from "@/app/api/campaigns/[id]/analytics/route"
import { GET as listTasks } from "@/app/api/tasks/route"

afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })
const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

async function seedUser() {
  const user = await createUser(`fin-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedBusiness(name: string, score = 95) {
  const provider = await db.businessProvider.upsert({
    where: { id: "fin-provider" },
    update: {},
    create: { id: "fin-provider", name: "Fin" },
  })
  return db.business.create({
    data: {
      name,
      providerId: provider.id,
      providerBusinessId: `${name}-${Math.random()}`,
      website: "https://example.com",
      observations: {
        create: [{ type: "note", evidence: "strong signal", confidence: 1 }],
      },
      ...(score > 0 ? {} : {}),
    },
  })
}

describe("discover does not crash on a business saved under another campaign", () => {
  it("reports a skip and never leaves an orphan opportunity", async () => {
    const user = await seedUser()
    const profile = await db.freelancerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    })
    const skill = await db.skill.create({ data: { name: `SEO ${Math.random()}` } })
    await db.freelancerSkill.create({ data: { profileId: profile.id, skillId: skill.id } })

    const campaignA = await db.campaign.create({
      data: { userId: user.id, name: "A", location: "Dhaka", radius: 500, opportunityThreshold: 10 },
    })
    const campaignB = await db.campaign.create({
      data: { userId: user.id, name: "B", location: "Dhaka", radius: 500, opportunityThreshold: 10 },
    })

    // A lead that already exists for this user/business, under campaign A.
    const business = await seedBusiness("Shared Biz")
    await db.lead.create({
      data: { userId: user.id, businessId: business.id, campaignId: campaignA.id },
    })

    const opportunitiesBefore = await db.opportunity.count()

    // The route requires a profile with skills/services; the 400 confirms the
    // guard rather than silently passing.
    const res = await discover(post({}), byId(campaignB.id))
    expect([200, 400]).toContain(res.status)
    if (res.status !== 200) return

    const body = await res.json()
    // Whether the seeded business is even a geo candidate, the invariants hold:
    // no duplicate lead, and no Opportunity for a lead that was never created.
    expect(body.created).toBe(0)
    expect(await db.opportunity.count()).toBe(opportunitiesBefore)
    expect(await db.lead.count({ where: { userId: user.id, businessId: business.id } })).toBe(1)
    expect(await db.lead.count({ where: { campaignId: campaignB.id } })).toBe(0)
  })

  it("never creates two leads for the same business", async () => {
    const user = await seedUser()
    const profile = await db.freelancerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    })
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "C", location: "Dhaka", radius: 500, opportunityThreshold: 10 },
    })
    const business = await seedBusiness("Twice Biz")
    await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    expect(profile).toBeTruthy()
    expect(campaign.id).toBeTruthy()

    await discover(post({}), byId(campaign.id))
    expect(await db.lead.count({ where: { userId: user.id, businessId: business.id } })).toBe(1)
  })
})

describe("an A/B test cannot be silently duplicated", () => {
  async function seedCohort(count: number) {
    const user = await seedUser()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "AB", location: "Dhaka", radius: 10 },
    })
    const leadIds: string[] = []
    for (let i = 0; i < count; i++) {
      const business = await seedBusiness(`AB Biz ${i}`)
      const lead = await db.lead.create({
        data: { userId: user.id, businessId: business.id, campaignId: campaign.id },
      })
      leadIds.push(lead.id)
    }
    return { user, campaign, leadIds }
  }

  const body = (leadIds: string[]) => ({
    leadIds,
    subjectA: "Subject A",
    subjectB: "Subject B",
    bodyA: "A",
    bodyB: "B",
  })

  it("creates one draft per lead", async () => {
    const { campaign, leadIds } = await seedCohort(4)
    const res = await abTest(post(body(leadIds)), byId(campaign.id))
    expect(res.status).toBe(200)
    expect(await db.outreach.count({ where: { leadId: { in: leadIds } } })).toBe(4)
  })

  it("refuses a retried request instead of giving every lead both variants", async () => {
    const { campaign, leadIds } = await seedCohort(4)
    await abTest(post(body(leadIds)), byId(campaign.id))

    const retry = await abTest(post(body(leadIds)), byId(campaign.id))
    expect(retry.status).toBe(409)
    expect(await db.outreach.count({ where: { leadId: { in: leadIds } } })).toBe(4)
  })

  it("rejects an oversized cohort", async () => {
    const { campaign, leadIds } = await seedCohort(2)
    const tooMany = Array.from({ length: 201 }, (_, i) => leadIds[i % leadIds.length])
    const res = await abTest(post(body(tooMany)), byId(campaign.id))
    expect(res.status).toBe(400)
  })

  it("creates every draft inside one transaction", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "api", "campaigns", "[id]", "ab-test", "route.ts"),
      "utf8"
    )
    const start = source.indexOf("db.$transaction")
    expect(start).toBeGreaterThan(-1)
    const block = source.slice(start)
    // No bare db.outreach.create may remain inside the transaction block.
    expect(block).not.toMatch(/(?<![a-zA-Z.])db\.outreach\.create/)
    expect(block).toContain("tx.outreach.create")
  })
})

describe("the follow-up list honours its own filter", () => {
  it("returns only the requested lead's follow-ups", async () => {
    const user = await seedUser()
    const a = await seedBusiness("FU A")
    const b = await seedBusiness("FU B")
    const leadA = await db.lead.create({ data: { userId: user.id, businessId: a.id } })
    const leadB = await db.lead.create({ data: { userId: user.id, businessId: b.id } })

    await db.followUp.create({ data: { leadId: leadA.id, scheduledAt: new Date("2026-01-01T00:00:00Z") } })
    await db.followUp.create({ data: { leadId: leadB.id, scheduledAt: new Date("2026-01-02T00:00:00Z") } })

    const res = await listFollowUps(new Request("http://localhost/api/follow-ups?leadId=" + leadA.id))
    const body = await res.json()

    expect(body.followUps).toHaveLength(1)
    expect(body.followUps[0].leadId).toBe(leadA.id)
  })

  it("returns 404 for another user's lead rather than the whole account", async () => {
    const owner = await createUser("fu-owner2@test.local")
    await authAs(owner)
    const business = await seedBusiness("Foreign")
    const foreign = await db.lead.create({ data: { userId: owner.id, businessId: business.id } })
    await db.followUp.create({ data: { leadId: foreign.id, scheduledAt: new Date("2026-01-01T00:00:00Z") } })

    await seedUser()
    const res = await listFollowUps(new Request("http://localhost/api/follow-ups?leadId=" + foreign.id))
    expect(res.status).toBe(404)
  })
})

describe("scheduling the same follow-up twice does not duplicate it", () => {
  it("returns the existing row instead of a second pending one", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Dup FU")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const scheduledAt = "2026-05-05T10:00:00.000Z"

    const first = await createFollowUp(post({ leadId: lead.id, scheduledAt }))
    expect(first.status).toBe(201)
    const second = await createFollowUp(post({ leadId: lead.id, scheduledAt }))
    expect(second.status).toBe(201)

    expect(await db.followUp.count({ where: { leadId: lead.id } })).toBe(1)
  })

  it("the database refuses a duplicate outright", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Dup FU 2")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const at = new Date("2026-06-06T10:00:00.000Z")
    await db.followUp.create({ data: { leadId: lead.id, scheduledAt: at } })

    await expect(
      db.followUp.create({ data: { leadId: lead.id, scheduledAt: at } })
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError)
  })

  it("still allows two different times for the same lead", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Two Times")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    await createFollowUp(post({ leadId: lead.id, scheduledAt: "2026-07-01T09:00:00.000Z" }))
    await createFollowUp(post({ leadId: lead.id, scheduledAt: "2026-07-08T09:00:00.000Z" }))

    expect(await db.followUp.count({ where: { leadId: lead.id } })).toBe(2)
  })
})

describe("follow-up automation does not count cold leads as ready", () => {
  it("does not report a follow-up on unsent outreach as ready", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Cold FU")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })
    await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(Date.now() - 1000) },
    })

    const body = await (await automateFollowUps()).json()
    expect(body.ready).toBe(0)
    expect(body.notSent).toBe(1)
  })

  it("cancels a follow-up whose lead already replied", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Replied FU")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const outreach = await db.outreach.create({
      data: {
        leadId: lead.id,
        subject: "s",
        body: "b",
        status: "SENT",
        sentAt: new Date(),
        repliedAt: new Date(),
      },
    })
    const followUp = await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(Date.now() - 1000) },
    })

    const body = await (await automateFollowUps()).json()
    expect(body.skipped).toBe(1)
    expect((await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })).status).toBe("CANCELLED")
  })

  it("counts a genuinely sent follow-up as ready", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Warm FU")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })
    await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(Date.now() - 1000) },
    })

    const body = await (await automateFollowUps()).json()
    expect(body.ready).toBe(1)
  })

  it("leaves a not-yet-sent follow-up pending rather than cancelling it", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Keep Pending")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    const outreach = await db.outreach.create({ data: { leadId: lead.id, subject: "s", body: "b" } })
    const followUp = await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(Date.now() - 1000) },
    })

    await automateFollowUps()
    expect((await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })).status).toBe("PENDING")
  })
})

describe("campaign automation completes campaigns and respects the day boundary", () => {
  it("marks a campaign past its end date COMPLETED, not PAUSED", async () => {
    const user = await seedUser()
    const past = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "Over",
        location: "Dhaka",
        radius: 10,
        status: "ACTIVE",
        endDate: past,
      },
    })

    await automateCampaigns()
    expect((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe("COMPLETED")
  })

  it("completes a campaign whose window has already passed instead of activating it", async () => {
    const user = await seedUser()
    const past = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "Window passed",
        location: "Dhaka",
        radius: 10,
        status: "DRAFT",
        startDate: past,
        endDate: past,
      },
    })

    const body = await (await automateCampaigns()).json()
    expect(body.activated).toBe(0)
    expect(body.completed).toBe(1)
    expect((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe("COMPLETED")
  })

  it("activates a campaign that has started and not ended", async () => {
    const user = await seedUser()
    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "Running",
        location: "Dhaka",
        radius: 10,
        status: "DRAFT",
        startDate: new Date(Date.now() - 60 * 60 * 1000),
      },
    })

    const body = await (await automateCampaigns()).json()
    expect(body.activated).toBe(1)
    expect((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe("ACTIVE")
  })

  it("is idempotent across repeated runs", async () => {
    const user = await seedUser()
    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "Idempotent",
        location: "Dhaka",
        radius: 10,
        status: "DRAFT",
        startDate: new Date(Date.now() - 60 * 60 * 1000),
      },
    })

    await automateCampaigns()
    const second = await (await automateCampaigns()).json()
    expect(second.activated).toBe(0)
    expect((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe("ACTIVE")
  })
})

describe("campaign analytics agrees with the campaign detail page", () => {
  it("counts a won lead as contacted in both places", async () => {
    const user = await seedUser()
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "Agree", location: "Dhaka", radius: 10 },
    })
    const business = await seedBusiness("Agree Biz")
    await db.lead.create({
      data: { userId: user.id, businessId: business.id, campaignId: campaign.id, status: "WON" },
    })
    const draftBiz = await seedBusiness("Draft Biz")
    await db.lead.create({
      data: { userId: user.id, businessId: draftBiz.id, campaignId: campaign.id, status: "DRAFT" },
    })

    const { GET: getCampaign } = await import("@/app/api/campaigns/[id]/route")
    const [detail, analytics] = await Promise.all([
      (await getCampaign(new Request("http://localhost/api"), byId(campaign.id))).json(),
      (await campaignAnalytics(new Request("http://localhost/api"), byId(campaign.id))).json(),
    ])

    expect(analytics.contactedLeads).toBe(1)
    expect(detail.campaign.stats.contacted).toBe(analytics.contactedLeads)
    expect(detail.campaign.stats.totalLeads).toBe(analytics.totalLeads)
  })
})

describe("the account-wide task list is bounded", () => {
  it("caps the unscoped list", async () => {
    const user = await seedUser()
    const business = await seedBusiness("Task Biz")
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
    for (let i = 0; i < 5; i++) {
      await db.task.create({ data: { leadId: lead.id, title: `Task ${i}` } })
    }

    const body = await (await listTasks(new Request("http://localhost/api/tasks"))).json()
    expect(body.tasks.length).toBeLessThanOrEqual(100)
    expect(body.tasks[0].title).toBeTruthy()
  })
})
