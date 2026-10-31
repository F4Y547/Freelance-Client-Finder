jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { createHmac } from "node:crypto"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as webhook } from "@/app/api/webhooks/email/route"
import { POST as createLead } from "@/app/api/leads/route"
import { POST as createFollowUp } from "@/app/api/follow-ups/route"
import { PATCH as patchAccount } from "@/app/api/email-accounts/[id]/route"
import { POST as bulkLeads } from "@/app/api/leads/bulk/route"
import { PATCH as patchLead } from "@/app/api/leads/[id]/route"

const SECRET = "whsec_test_secret_value"
const OLD_SECRET = process.env.EMAIL_WEBHOOK_SECRET

beforeAll(() => {
  process.env.EMAIL_WEBHOOK_SECRET = SECRET
})
afterAll(() => {
  process.env.EMAIL_WEBHOOK_SECRET = OLD_SECRET
})
afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

function sign(body: string, timestamp = Date.now()) {
  const signature = createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex")
  return { "x-webhook-signature": `sha256=${signature}`, "x-webhook-timestamp": String(timestamp) }
}

async function seedOutreach() {
  const user = await createUser(`wh-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.upsert({
    where: { id: "wh-provider" },
    update: {},
    create: { id: "wh-provider", name: "WH" },
  })
  const business = await db.business.create({
    data: {
      name: "WH Biz",
      email: "bounce@example.com",
      providerId: provider.id,
      providerBusinessId: `wh-${Math.random()}`,
    },
  })
  const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
  const outreach = await db.outreach.create({
    data: { leadId: lead.id, subject: "Hi", body: "Hello", status: "SENT", sentAt: new Date() },
  })
  return { user, lead, outreach }
}

const whPost = (body: unknown, headers: Record<string, string>) =>
  webhook(
    new Request("http://localhost/api/webhooks/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  )

describe("email webhook authentication cannot be replayed or guessed", () => {
  it("rejects a request with the old plain static-secret header", async () => {
    const { outreach } = await seedOutreach()
    const res = await whPost(
      { outreachId: outreach.id, event: "bounced" },
      { "x-webhook-secret": SECRET }
    )
    expect(res.status).toBe(401)
    expect(await db.outreachEvent.count()).toBe(0)
  })

  it("rejects a missing signature", async () => {
    const { outreach } = await seedOutreach()
    const res = await whPost({ outreachId: outreach.id, event: "bounced" }, {})
    expect(res.status).toBe(401)
  })

  it("accepts a correctly signed request", async () => {
    const { outreach } = await seedOutreach()
    const body = JSON.stringify({ outreachId: outreach.id, event: "delivered" })
    const res = await whPost(body, sign(body))
    expect(res.status).toBe(200)
    expect(await db.outreachEvent.count({ where: { type: "DELIVERED" } })).toBe(1)
  })

  it("rejects a signature computed over a different body", async () => {
    const { outreach } = await seedOutreach()
    const timestamp = Date.now()
    const headers = sign("a different body", timestamp)
    const res = await whPost({ outreachId: outreach.id, event: "bounced" }, headers)
    expect(res.status).toBe(401)
  })

  it("rejects a replayed request outside the freshness window", async () => {
    const { outreach } = await seedOutreach()
    const body = JSON.stringify({ outreachId: outreach.id, event: "opened" })
    const old = Date.now() - 60 * 60 * 1000
    const res = await whPost(body, sign(body, old))
    expect(res.status).toBe(401)
    expect(await db.outreachEvent.count()).toBe(0)
  })

  it("rejects a truncated signature of the right length", async () => {
    const { outreach } = await seedOutreach()
    const body = JSON.stringify({ outreachId: outreach.id, event: "opened" })
    const res = await whPost(body, { ...sign(body), "x-webhook-signature": "sha256=" + "0".repeat(64) })
    expect(res.status).toBe(401)
  })

  it("is idempotent when the provider retries the same eventId", async () => {
    const { outreach, lead } = await seedOutreach()
    const payload = { outreachId: outreach.id, event: "bounced", eventId: "evt-dup-1" }
    const body = JSON.stringify(payload)

    const first = await whPost(body, sign(body))
    expect(first.status).toBe(200)
    const second = await whPost(body, sign(body))
    expect(second.status).toBe(200)

    expect(await db.outreachEvent.count({ where: { type: "BOUNCED" } })).toBe(1)
    expect(await db.suppressionList.count({ where: { userId: lead.userId } })).toBe(1)
  })
})

describe("lead campaignId must belong to the caller", () => {
  it("rejects another user's campaign", async () => {
    const owner = await createUser("camp-owner@test.local")
    await authAs(owner)
    const provider = await db.businessProvider.upsert({
      where: { id: "c-provider" },
      update: {},
      create: { id: "c-provider", name: "C" },
    })
    const campaign = await db.campaign.create({ data: { userId: owner.id, name: "Theirs" } })
    const business = await db.business.create({
      data: { name: "B", providerId: provider.id, providerBusinessId: `c-${Math.random()}` },
    })

    await createUser("camp-intruder@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "camp-intruder@test.local" } }))

    const res = await createLead(
      new Request("http://localhost/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id, campaignId: campaign.id }),
      })
    )
    expect(res.status).toBe(404)
    expect(await db.lead.count()).toBe(0)
  })

  it("accepts the caller's own campaign", async () => {
    const user = await createUser("camp-self@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "c2-provider" },
      update: {},
      create: { id: "c2-provider", name: "C2" },
    })
    const campaign = await db.campaign.create({ data: { userId: user.id, name: "Mine" } })
    const business = await db.business.create({
      data: { name: "B2", providerId: provider.id, providerBusinessId: `c2-${Math.random()}` },
    })

    const res = await createLead(
      new Request("http://localhost/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id, campaignId: campaign.id }),
      })
    )
    expect(res.status).toBe(201)
  })
})

describe("follow-up outreachId must belong to the caller and the lead", () => {
  it("rejects an outreach from a different user", async () => {
    const owner = await createUser("fu-owner@test.local")
    await authAs(owner)
    const provider = await db.businessProvider.upsert({
      where: { id: "f-provider" },
      update: {},
      create: { id: "f-provider", name: "F" },
    })
    const b1 = await db.business.create({
      data: { name: "FB1", providerId: provider.id, providerBusinessId: `f1-${Math.random()}` },
    })
    const b2 = await db.business.create({
      data: { name: "FB2", providerId: provider.id, providerBusinessId: `f2-${Math.random()}` },
    })
    const ownerLead = await db.lead.create({ data: { userId: owner.id, businessId: b1.id } })
    const foreignOutreach = await db.outreach.create({
      data: { leadId: ownerLead.id, subject: "s", body: "b" },
    })

    await createUser("fu-intruder@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "fu-intruder@test.local" } }))
    const intruderLead = await db.lead.create({ data: { userId: (await db.user.findUniqueOrThrow({ where: { email: "fu-intruder@test.local" } })).id, businessId: b2.id } })

    const res = await createFollowUp(
      new Request("http://localhost/api/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: intruderLead.id,
          outreachId: foreignOutreach.id,
          scheduledAt: new Date().toISOString(),
        }),
      })
    )
    expect(res.status).toBe(404)
    expect(await db.followUp.count()).toBe(0)
  })
})

describe("email account PATCH validates before mutating", () => {
  async function seedAccounts() {
    const user = await createUser(`ea-${Math.random()}@test.local`)
    await authAs(user)
    const a = await db.emailAccount.create({
      data: { userId: user.id, email: "a@test.local", provider: "GMAIL", isDefault: true },
    })
    const b = await db.emailAccount.create({
      data: { userId: user.id, email: "b@test.local", provider: "GMAIL" },
    })
    return { user, a, b }
  }

  const patch = (id: string, body: unknown) =>
    patchAccount(
      new Request(`http://localhost/api?id=${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) }
    )

  it("rejects a non-boolean isActive with 400", async () => {
    const { b } = await seedAccounts()
    const res = await patch(b.id, { isActive: "yes" })
    expect(res.status).toBe(400)
  })

  it("does not clear the existing default when the request is invalid", async () => {
    const { a, b } = await seedAccounts()
    const res = await patch(b.id, { isDefault: true, isActive: null })
    expect(res.status).toBe(400)
    expect((await db.emailAccount.findUniqueOrThrow({ where: { id: a.id } })).isDefault).toBe(true)
  })

  it("moves the default flag when the request is valid", async () => {
    const { a, b } = await seedAccounts()
    const res = await patch(b.id, { isDefault: true })
    expect(res.status).toBe(200)
    expect((await db.emailAccount.findUniqueOrThrow({ where: { id: a.id } })).isDefault).toBe(false)
    expect((await db.emailAccount.findUniqueOrThrow({ where: { id: b.id } })).isDefault).toBe(true)
  })
})

describe("bulk status rejects values outside the lead status set", () => {
  it("rejects an arbitrary status string", async () => {
    const user = await createUser("bs@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "bs-provider" },
      update: {},
      create: { id: "bs-provider", name: "BS" },
    })
    const business = await db.business.create({
      data: { name: "BSB", providerId: provider.id, providerBusinessId: `bs-${Math.random()}` },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await bulkLeads(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status", status: "ARCHIVED_LEAD", leadIds: [lead.id] }),
      })
    )
    expect(res.status).toBe(400)
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
  })

  it("does not 404 when the same id is sent twice", async () => {
    const user = await createUser("bs-dup@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "bs2-provider" },
      update: {},
      create: { id: "bs2-provider", name: "BS2" },
    })
    const business = await db.business.create({
      data: { name: "BSB2", providerId: provider.id, providerBusinessId: `bs2-${Math.random()}` },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await bulkLeads(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archive", leadIds: [lead.id, lead.id] }),
      })
    )
    expect(res.status).toBe(200)
    expect((await res.json()).affected).toBe(1)
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).archived).toBe(true)
  })
})

describe("single-lead status update keeps its audit row atomic", () => {
  it("records exactly one history row and the matching status", async () => {
    const user = await createUser("lh@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "lh-provider" },
      update: {},
      create: { id: "lh-provider", name: "LH" },
    })
    const business = await db.business.create({
      data: { name: "LHB", providerId: provider.id, providerBusinessId: `lh-${Math.random()}` },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await patchLead(
      new Request(`http://localhost/api`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "WON" }),
      }),
      { params: Promise.resolve({ id: lead.id }) }
    )
    expect(res.status).toBe(200)
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("WON")
    const history = await db.leadStatusHistory.findMany({ where: { leadId: lead.id } })
    expect(history).toHaveLength(1)
    expect(history[0].fromStatus).toBe("DRAFT")
    expect(history[0].toStatus).toBe("WON")
  })
})
