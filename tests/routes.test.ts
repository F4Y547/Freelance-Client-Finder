jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb, tokenFor } from "./helpers/db"
import { PATCH as patchNotification } from "@/app/api/notifications/route"
import { GET as getLeads } from "@/app/api/leads/route"
import { GET as getCampaigns, POST as createCampaign } from "@/app/api/campaigns/route"
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route"
import { POST as resetPassword } from "@/app/api/auth/reset-password/route"
import { GET as getAuditLogs } from "@/app/api/admin/audit/route"

describe("admin audit log", () => {
  const auditGet = (query = "") =>
    getAuditLogs(new Request(`http://localhost/api/admin/audit${query}`))

  it("parses structured details and survives malformed ones", async () => {
    const user = await createUser("audit@test.local")
    await authAs(user)
    await db.auditLog.create({
      data: { userId: user.id, action: "lead.created", resource: "Lead", details: JSON.stringify({ id: "x" }) },
    })
    await db.auditLog.create({
      data: { userId: user.id, action: "legacy.row", resource: "Lead", details: "not-json{" },
    })

    const res = await auditGet()
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.total).toBe(2)
    expect(body.logs[0].details).toEqual({ raw: "not-json{" })
    expect(body.logs[1].details).toEqual({ id: "x" })
  })

  it("scopes logs to the caller and paginates", async () => {
    const user = await createUser("audit-scope@test.local")
    const other = await createUser("audit-other@test.local")
    await authAs(user)
    for (let i = 0; i < 3; i++) {
      await db.auditLog.create({ data: { userId: user.id, action: `a${i}`, resource: "Lead" } })
    }
    await db.auditLog.create({ data: { userId: other.id, action: "theirs", resource: "Lead" } })

    const firstPage = await (await auditGet("?page=1&limit=2")).json()
    expect(firstPage.logs).toHaveLength(2)
    expect(firstPage.total).toBe(3)
    expect(firstPage.totalPages).toBe(2)
    expect(firstPage.logs.every((l: { action: string }) => l.action !== "theirs")).toBe(true)
  })
})

const json = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const put = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const get = (url: string) => new Request(`http://localhost${url}`)

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

describe("notification ownership (IDOR regression)", () => {
  it("lets the owner mark a notification read", async () => {
    const owner = await createUser("owner@test.local")
    await authAs(owner)
    const notification = await db.notification.create({
      data: { userId: owner.id, type: "lead_created", title: "New lead", body: "Saved" },
    })

    const res = await patchNotification(
      new Request("http://localhost/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notification.id }),
      })
    )

    expect(res.status).toBe(200)
    expect((await db.notification.findUnique({ where: { id: notification.id } }))?.read).toBe(true)
  })

  it("refuses to touch another user's notification", async () => {
    const victim = await createUser("victim@test.local")
    await db.notification.create({
      data: { userId: victim.id, type: "lead_created", title: "Victim", body: "Private" },
    })
    const notification = await db.notification.findFirstOrThrow({ where: { userId: victim.id } })

    const attacker = await createUser("attacker@test.local")
    await authAs(attacker)

    const res = await patchNotification(
      new Request("http://localhost/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notification.id }),
      })
    )

    expect(res.status).toBe(404)
    expect((await db.notification.findUnique({ where: { id: notification.id } }))?.read).toBe(false)
  })

  it("marks all read only for the caller", async () => {
    const user = await createUser("bulk@test.local")
    const other = await createUser("other@test.local")
    await db.notification.createMany({
      data: [
        { userId: user.id, type: "x", title: "a", body: "" },
        { userId: other.id, type: "x", title: "b", body: "" },
      ],
    })
    await authAs(user)

    const res = await patchNotification(
      new Request("http://localhost/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      })
    )

    expect(res.status).toBe(200)
    expect(await db.notification.count({ where: { userId: user.id, read: false } })).toBe(0)
    expect(await db.notification.count({ where: { userId: other.id, read: false } })).toBe(1)
  })
})

describe("leads list contract (pagination + payload trim)", () => {
  async function seedLeads(userId: string, count: number) {
    const provider = await db.businessProvider.upsert({
      where: { id: "test-provider" },
      update: {},
      create: { id: "test-provider", name: "Test" },
    })
    const created: string[] = []
    for (let i = 0; i < count; i++) {
      const business = await db.business.create({
        data: {
          name: `Business ${i}`,
          providerId: provider.id,
          providerBusinessId: `p-${i}`,
          email: `b${i}@test.local`,
        },
      })
      const lead = await db.lead.create({ data: { userId, businessId: business.id, status: "DRAFT" } })
      created.push(lead.id)
    }
    return created
  }

  it("paginates and reports the full total", async () => {
    const user = await createUser("pager@test.local")
    await authAs(user)
    await seedLeads(user.id, 7)

    const first = await (await getLeads(get("/api/leads?pageSize=3&page=1"))).json()
    expect(first.leads).toHaveLength(3)
    expect(first.total).toBe(7)
    expect(first.pageSize).toBe(3)

    const last = await (await getLeads(get("/api/leads?pageSize=3&page=3"))).json()
    expect(last.leads).toHaveLength(1)

    const ids = new Set(first.leads.map((l: { id: string }) => l.id))
    const second = await (await getLeads(get("/api/leads?pageSize=3&page=2"))).json()
    for (const lead of second.leads) expect(ids.has(lead.id)).toBe(false)
  })

  it("returns only the fields list views need", async () => {
    const user = await createUser("shape@test.local")
    await authAs(user)
    await seedLeads(user.id, 1)

    const body = await (await getLeads(get("/api/leads"))).json()
    const lead = body.leads[0]

    expect(Object.keys(lead).sort()).toEqual(
      ["archived", "business", "createdAt", "id", "opportunity", "status"].sort()
    )
    expect(Object.keys(lead.business).sort()).toEqual(
      ["category", "city", "email", "name", "phone", "website"].sort()
    )
    expect(lead.opportunity).toBeNull()
  })

  it("never returns another user's leads", async () => {
    const other = await createUser("other-leads@test.local")
    await seedLeads(other.id, 2)
    const user = await createUser("mine@test.local")
    await authAs(user)

    const body = await (await getLeads(get("/api/leads"))).json()
    expect(body.leads).toHaveLength(0)
    expect(body.total).toBe(0)
  })
})

describe("campaign list normalization", () => {
  it("parses categories and derives leads/_count", async () => {
    const user = await createUser("campaigns@test.local")
    await authAs(user)
    const provider = await db.businessProvider.create({ data: { id: "p2", name: "P2" } })
    const business = await db.business.create({
      data: { name: "B", providerId: provider.id, providerBusinessId: "b-1" },
    })
    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "C",
        location: "Dhaka",
        radius: 10,
        categories: JSON.stringify(["Cafe", "Restaurant"]),
        status: "ACTIVE",
      },
    })
    await db.lead.create({
      data: { userId: user.id, businessId: business.id, campaignId: campaign.id },
    })

    const body = await (await getCampaigns(get("/api/campaigns"))).json()
    const found = body.campaigns[0]

    expect(found.categories).toEqual(["Cafe", "Restaurant"])
    expect(found.leadsByStatus).toEqual({ DRAFT: 1 })
    expect(found._count.leads).toBe(1)
  })

  it("serves a lightweight summary without the campaign graph", async () => {
    const user = await createUser("summary@test.local")
    await authAs(user)
    await db.campaign.createMany({
      data: [
        { userId: user.id, name: "A", location: "x", radius: 5, status: "ACTIVE" },
        { userId: user.id, name: "B", location: "x", radius: 5, status: "DRAFT" },
        { userId: user.id, name: "C", location: "x", radius: 5, status: "ACTIVE" },
      ],
    })

    const body = await (await getCampaigns(get("/api/campaigns?summary=1"))).json()
    expect(body).toEqual({ total: 3, active: 2 })
  })

  it("rejects campaigns missing required fields", async () => {
    const user = await createUser("invalid@test.local")
    await authAs(user)
    const res = await createCampaign(json({ name: "", location: "x", radius: 5 }))
    expect(res.status).toBe(400)
  })
})

describe("profile save (Decimal coercion + skills)", () => {
  it("accepts decimal strings, nulls and persists skills", async () => {
    const user = await createUser("profile@test.local")
    await authAs(user)

    const res = await putProfile(
      put({
        displayName: "Profile User",
        headline: "Dev",
        bio: null,
        hourlyRate: "55",
        yearsOfExperience: "6",
        preferredIndustries: ["Cafe"],
        skills: ["React", "Node.js"],
      })
    )

    expect(res.status).toBe(200)

    const stored = await db.freelancerProfile.findUniqueOrThrow({
      where: { userId: user.id },
      include: { skills: { include: { skill: true } } },
    })

    expect(Number(stored.hourlyRate)).toBe(55)
    expect(stored.yearsOfExperience).toBe(6)
    expect(stored.bio).toBeNull()
    expect(stored.preferredIndustries).toBe(JSON.stringify(["Cafe"]))
    expect(stored.skills.map((s) => s.skill.name).sort()).toEqual(["Node.js", "React"])
  })

  it("returns preferredIndustries as an array on read", async () => {
    const user = await createUser("read@test.local")
    await authAs(user)
    await db.freelancerProfile.update({
      where: { userId: user.id },
      data: { preferredIndustries: JSON.stringify(["Cafe", "Gym"]) },
    })

    const body = await (await getProfile()).json()
    expect(body.profile.preferredIndustries).toEqual(["Cafe", "Gym"])
  })
})

describe("password reset tokens", () => {
  it("rejects a normal session token", async () => {
    const user = await createUser("reset@test.local")
    const sessionToken = await tokenFor(user.id, user.email)

    const res = await resetPassword(json({ token: sessionToken, password: "NewPassword1!" }))
    expect(res.status).toBe(400)

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(stored.passwordHash).toBe("hash")
  })

  it("accepts a purpose-bound token once and rejects the replay", async () => {
    const user = await createUser("replay@test.local")
    const fresh = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    const token = await tokenFor(user.id, user.email, {
      purpose: "password-reset",
      pw: fresh.updatedAt.getTime(),
    })

    const first = await resetPassword(json({ token, password: "FirstPassword1!" }))
    expect(first.status).toBe(200)

    const replay = await resetPassword(json({ token, password: "SecondPassword1!" }))
    expect(replay.status).toBe(400)
  })

  it("never returns a reset token in the response", async () => {
    await createUser("noleak@test.local")
    const res = await resetPassword(json({ email: "noleak@test.local" }))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.resetToken).toBeUndefined()
    expect(body.message).toBe("If an account exists, a reset link has been sent")
  })
})
