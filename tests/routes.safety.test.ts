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
import { POST as bulkLeads } from "@/app/api/leads/bulk/route"
import { PATCH as patchFollowUp, DELETE as deleteFollowUp } from "@/app/api/follow-ups/route"
import { PATCH as patchOutreach } from "@/app/api/outreach/[id]/route"
import { POST as emailWebhook } from "@/app/api/webhooks/email/route"
import {
  GET as getEvents,
  POST as postEventRoute,
} from "@/app/api/outreach/[id]/events/route"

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

const patch = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const patchById = (id: string, body: unknown) =>
  patchOutreach(
    new Request(`http://localhost/api/outreach/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  )

const del = (url: string) => new Request(`http://localhost${url}`, { method: "DELETE" })

async function makeLead(userId: string, overrides: { status?: string; email?: string } = {}) {
  const provider = await db.businessProvider.upsert({
    where: { id: "safety-provider" },
    update: {},
    create: { id: "safety-provider", name: "Safety" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      email: overrides.email ?? `biz${Math.random()}@test.local`,
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  return db.lead.create({
    data: {
      userId,
      businessId: business.id,
      status: overrides.status ?? "DRAFT",
      consentStatus: "OPTED_IN",
    },
  })
}

describe("bulk lead operations", () => {
  it("archives the caller's leads", async () => {
    const user = await createUser("bulk-archive@test.local")
    await authAs(user)
    const a = await makeLead(user.id)
    const b = await makeLead(user.id)

    const res = await bulkLeads(post({ leadIds: [a.id, b.id], action: "archive" }))
    expect(res.status).toBe(200)
    expect((await res.json()).affected).toBe(2)
    expect(await db.lead.count({ where: { userId: user.id, archived: true } })).toBe(2)
  })

  it("records status history on bulk status changes", async () => {
    const user = await createUser("bulk-status@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await bulkLeads(post({ leadIds: [lead.id], action: "status", status: "QUALIFIED" }))
    expect(res.status).toBe(200)

    const updated = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    expect(updated.status).toBe("QUALIFIED")

    const history = await db.leadStatusHistory.findMany({ where: { leadId: lead.id } })
    expect(history).toHaveLength(1)
    expect(history[0].toStatus).toBe("QUALIFIED")
  })

  it("refuses a batch that includes another user's lead and changes nothing", async () => {
    const victim = await createUser("bulk-victim@test.local")
    const victimLead = await makeLead(victim.id)
    const attacker = await createUser("bulk-attacker@test.local")
    const attackerLead = await makeLead(attacker.id)
    await authAs(attacker)

    const res = await bulkLeads(
      post({ leadIds: [attackerLead.id, victimLead.id], action: "delete" })
    )

    expect(res.status).toBe(404)
    expect(await db.lead.findUnique({ where: { id: attackerLead.id } })).not.toBeNull()
    expect(await db.lead.findUnique({ where: { id: victimLead.id } })).not.toBeNull()
  })
})

describe("follow-up updates", () => {
  async function makeFollowUp(userId: string) {
    const lead = await makeLead(userId)
    const followUp = await db.followUp.create({
      data: { leadId: lead.id, scheduledAt: new Date(Date.now() + 86400000) },
    })
    return { lead, followUp }
  }

  it("lets the owner complete a follow-up", async () => {
    const user = await createUser("fu-owner@test.local")
    await authAs(user)
    const { followUp } = await makeFollowUp(user.id)

    const res = await patchFollowUp(
      patch(`/api/follow-ups?id=${followUp.id}`, {
        status: "COMPLETED",
        completedAt: new Date().toISOString(),
      })
    )

    expect(res.status).toBe(200)
    const stored = await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })
    expect(stored.status).toBe("COMPLETED")
    expect(stored.completedAt).not.toBeNull()
  })

  it("blocks another user from completing or deleting it", async () => {
    const victim = await createUser("fu-victim@test.local")
    const { followUp } = await makeFollowUp(victim.id)
    const attacker = await createUser("fu-attacker@test.local")
    await authAs(attacker)

    const patchRes = await patchFollowUp(
      patch(`/api/follow-ups?id=${followUp.id}`, { status: "CANCELLED" })
    )
    const deleteRes = await deleteFollowUp(del(`/api/follow-ups?id=${followUp.id}`))

    expect(patchRes.status).toBe(404)
    expect(deleteRes.status).toBe(404)
    expect((await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })).status).toBe("PENDING")
  })

  it("requires an id", async () => {
    const user = await createUser("fu-noid@test.local")
    await authAs(user)
    const res = await patchFollowUp(patch("/api/follow-ups", { status: "COMPLETED" }))
    expect(res.status).toBe(400)
  })
})

describe("outreach send never fakes delivery", () => {
  async function makeOutreach(userId: string) {
    const lead = await makeLead(userId, { email: "target@test.local" })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "Hello", body: "Hi", status: "DRAFT" },
    })
    return { lead, outreach }
  }

  it("refuses without a connected email account and changes nothing", async () => {
    const user = await createUser("send-noacct@test.local")
    await authAs(user)
    const { lead, outreach } = await makeOutreach(user.id)

    const res = await patchById(outreach.id, { status: "SENT" })

    expect(res.status).toBe(400)
    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).status).toBe("DRAFT")
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
    expect(await db.followUp.count({ where: { outreachId: outreach.id } })).toBe(0)
  })

  it("fails with 502 when no transport is configured and still changes nothing", async () => {
    const user = await createUser("send-notransport@test.local")
    await authAs(user)
    const { lead, outreach } = await makeOutreach(user.id)
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
    })

    const res = await patchById(outreach.id, { status: "SENT" })

    expect(res.status).toBe(502)
    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).sentAt).toBeNull()
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
    expect(await db.followUp.count({ where: { outreachId: outreach.id } })).toBe(0)
  })

  it("still blocks leads with no email address", async () => {
    const user = await createUser("send-noemail@test.local")
    await authAs(user)
    const provider = await db.businessProvider.upsert({
      where: { id: "safety-provider" },
      update: {},
      create: { id: "safety-provider", name: "Safety" },
    })
    const business = await db.business.create({
      data: { name: "No Email Biz", providerId: provider.id, providerBusinessId: `p-${Math.random()}` },
    })
    const lead = await db.lead.create({
      data: { userId: user.id, businessId: business.id, consentStatus: "OPTED_IN" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true },
    })

    const res = await patchById(outreach.id, { status: "SENT" })
    expect(res.status).toBe(400)
  })
})

describe("suppression list blocks sending", () => {
  it("refuses to send to a suppressed address, case-insensitively", async () => {
    const user = await createUser("suppress-send@test.local")
    await authAs(user)

    await db.suppressionList.create({
      data: { userId: user.id, email: "blocked@shop.test", reason: "unsubscribed" },
    })

    const provider = await db.businessProvider.upsert({
      where: { id: "safety-provider" },
      update: {},
      create: { id: "safety-provider", name: "Safety" },
    })
    const business = await db.business.create({
      data: {
        name: "Blocked Shop",
        email: "Blocked@Shop.TEST",
        providerId: provider.id,
        providerBusinessId: `p-${Math.random()}`,
      },
    })
    const lead = await db.lead.create({
      data: { userId: user.id, businessId: business.id, consentStatus: "OPTED_IN" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
    })

    const res = await patchOutreach(
      new Request(`http://localhost/api/outreach/${outreach.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      }),
      { params: Promise.resolve({ id: outreach.id }) }
    )

    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/suppression list/i)
    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
  })
})

describe("a dry run never claims delivery", () => {
  async function outreachFixture(email: string) {
    const user = await createUser(`dry-${Math.random()}@test.local`)
    await authAs(user)
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
    })
    const provider = await db.businessProvider.upsert({
      where: { id: "dry-provider" },
      update: {},
      create: { id: "dry-provider", name: "Dry" },
    })
    const business = await db.business.create({
      data: { name: "Prospect", email, providerId: provider.id, providerBusinessId: "p-dry" },
    })
    const lead = await db.lead.create({
      data: { userId: user.id, businessId: business.id, consentStatus: "OPTED_IN" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })
    return { user, lead, outreach }
  }

  const send = (id: string) =>
    patchOutreach(
      new Request(`http://localhost/api/outreach/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      }),
      { params: Promise.resolve({ id }) }
    )

  it("rehearses the pipeline without ever recording delivery", async () => {
    const { lead, outreach } = await outreachFixture("buyer@prospect.test")

    process.env.EMAIL_TRANSPORT = "dry-run"
    let res: Response
    try {
      res = await send(outreach.id)
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.simulated).toBe(true)
    expect(body.followUpsScheduled).toBe(3)

    const stored = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
    expect(stored.status).toBe("DRAFT")
    expect(stored.sentAt).toBeNull()
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id, type: "SENT" } })).toBe(0)
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id, type: "SIMULATED" } })).toBe(1)
    expect(await db.followUp.count({ where: { leadId: lead.id } })).toBe(3)
  })

  it("refuses an unimplemented transport instead of faking delivery", async () => {
    const { outreach } = await outreachFixture("buyer2@prospect.test")

    process.env.EMAIL_TRANSPORT = "resend"
    let res: Response
    try {
      res = await send(outreach.id)
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    expect(res.status).toBe(502)
    expect((await res.json()).error).toMatch(/unsupported email transport/i)

    const stored = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
    expect(stored.status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
  })
})

describe("sending never borrows another user's mailbox", () => {
  it("fails rather than sending from a different user's account", async () => {
    const attacker = await createUser("mail-attacker@test.local")
    const victim = await createUser("mail-victim@test.local")

    await db.emailAccount.create({
      data: {
        userId: victim.id,
        provider: "GMAIL",
        email: "victim@corp.test",
        isActive: true,
        isDefault: true,
      },
    })
    await authAs(attacker)

    const provider = await db.businessProvider.upsert({
      where: { id: "mail-provider" },
      update: {},
      create: { id: "mail-provider", name: "Mail" },
    })
    const business = await db.business.create({
      data: {
        name: "Prospect",
        email: "buyer@prospect.test",
        providerId: provider.id,
        providerBusinessId: "p-1",
      },
    })
    const lead = await db.lead.create({
      data: { userId: attacker.id, businessId: business.id, consentStatus: "OPTED_IN" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })

    process.env.EMAIL_TRANSPORT = "test"
    let res: Response
    try {
      res = await patchOutreach(
        new Request(`http://localhost/api/outreach/${outreach.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "SENT" }),
        }),
        { params: Promise.resolve({ id: outreach.id }) }
      )
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/email account/i)
    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).status).toBe("DRAFT")
    expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
  })

  it("uses the sender's own default account", async () => {
    const user = await createUser("mail-owner@test.local")
    const other = await createUser("mail-other@test.local")

    await db.emailAccount.create({
      data: { userId: other.id, provider: "GMAIL", email: "other@corp.test", isActive: true, isDefault: true },
    })
    await db.emailAccount.create({
      data: { userId: user.id, provider: "OUTLOOK", email: "mine@corp.test", isActive: true, isDefault: true },
    })
    await authAs(user)

    const provider = await db.businessProvider.upsert({
      where: { id: "mail-provider" },
      update: {},
      create: { id: "mail-provider", name: "Mail" },
    })
    const business = await db.business.create({
      data: {
        name: "Prospect Two",
        email: "buyer2@prospect.test",
        providerId: provider.id,
        providerBusinessId: "p-2",
      },
    })
    const lead = await db.lead.create({
      data: { userId: user.id, businessId: business.id, consentStatus: "OPTED_IN" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
    })

    process.env.EMAIL_TRANSPORT = "dry-run"
    let res: Response
    try {
      res = await patchOutreach(
        new Request(`http://localhost/api/outreach/${outreach.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "SENT" }),
        }),
        { params: Promise.resolve({ id: outreach.id }) }
      )
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    expect(res.status).toBe(200)
    expect((await res.json()).simulated).toBe(true)
    const events = await db.outreachEvent.findMany({ where: { outreachId: outreach.id } })
    const simulated = events.find((e) => e.type === "SIMULATED")
    expect(simulated).toBeDefined()
    const metadata = JSON.parse(simulated?.metadata ?? "{}")
    const used = await db.emailAccount.findUniqueOrThrow({ where: { id: metadata.accountId } })
    expect(used.userId).toBe(user.id)
    expect(used.email).toBe("mine@corp.test")
  })
})

describe("bounces stop future outreach", () => {
  const webhookPost = (outreachId: string, event: string) => {
    const body = JSON.stringify({ outreachId, event })
    const secret = process.env.EMAIL_WEBHOOK_SECRET!
    const timestamp = String(Date.now())
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.${body}`)
      .digest("hex")
    return emailWebhook(
      new Request("http://localhost/api/webhooks/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature": `sha256=${signature}`,
          "x-webhook-timestamp": timestamp,
        },
        body,
      })
    )
  }

  it("suppresses the address, blocks the lead and cancels pending follow-ups", async () => {
    const user = await createUser("bounce@test.local")
    const lead = await makeLead(user.id, { status: "CONTACTED", email: "Bounced@Shop.TEST" })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })
    await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(), status: "PENDING" },
    })

    const res = await webhookPost(outreach.id, "bounced")
    expect(res.status).toBe(200)

    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).bouncedAt).not.toBeNull()
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DO_NOT_CONTACT")

    const suppression = await db.suppressionList.findFirstOrThrow({ where: { userId: user.id } })
    expect(suppression.email).toBe("bounced@shop.test")

    const followUp = await db.followUp.findFirstOrThrow({ where: { outreachId: outreach.id } })
    expect(followUp.status).toBe("CANCELLED")
  })

  it("is idempotent when the provider retries the bounce", async () => {
    const user = await createUser("bounce-retry@test.local")
    const lead = await makeLead(user.id, { status: "CONTACTED" })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })

    await webhookPost(outreach.id, "bounced")
    await webhookPost(outreach.id, "bounced")

    expect(await db.suppressionList.count({ where: { userId: user.id } })).toBe(1)
  })

  it("blocks a later send to the bounced address", async () => {
    const user = await createUser("bounce-send@test.local")
    await authAs(user)
    const lead = await makeLead(user.id, { status: "CONTACTED", email: "dead@shop.test" })
    const bounced = await db.outreach.create({
      data: { leadId: lead.id, subject: "s1", body: "b", status: "SENT", sentAt: new Date() },
    })
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
    })

    await webhookPost(bounced.id, "bounced")

    const next = await db.outreach.create({
      data: { leadId: lead.id, subject: "s2", body: "b", status: "DRAFT" },
    })
    const res = await patchOutreach(
      new Request(`http://localhost/api/outreach/${next.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      }),
      { params: Promise.resolve({ id: next.id }) }
    )

    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/suppression list/i)
  })

  it("leaves delivered events alone", async () => {
    const user = await createUser("delivered@test.local")
    const lead = await makeLead(user.id, { status: "CONTACTED" })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })

    const res = await webhookPost(outreach.id, "delivered")
    expect(res.status).toBe(200)

    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("CONTACTED")
    expect(await db.suppressionList.count({ where: { userId: user.id } })).toBe(0)
  })
})

describe("outreach events endpoint matches the webhook", () => {
  async function outreachFor(email: string) {
    const user = await createUser(`events-${Math.random()}@test.local`)
    await authAs(user)
    const lead = await makeLead(user.id, { status: "CONTACTED", email })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })
    return { user, lead, outreach }
  }

  const postEvent = (id: string, type: string) =>
    postEventRoute(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      }),
      { params: Promise.resolve({ id }) }
    )

  it("suppresses on bounce exactly like the webhook does", async () => {
    const { user, lead, outreach } = await outreachFor("events-bounce@shop.test")
    await db.followUp.create({
      data: { leadId: lead.id, outreachId: outreach.id, scheduledAt: new Date(), status: "PENDING" },
    })

    const res = await postEvent(outreach.id, "BOUNCED")
    expect(res.status).toBe(201)

    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DO_NOT_CONTACT")
    const suppression = await db.suppressionList.findFirstOrThrow({ where: { userId: user.id } })
    expect(suppression.email).toBe("events-bounce@shop.test")
    expect((await db.followUp.findFirstOrThrow({ where: { outreachId: outreach.id } })).status).toBe(
      "CANCELLED"
    )
  })

  it("serves events even when stored metadata is corrupt", async () => {
    const { outreach } = await outreachFor("corrupt@test.local")
    await db.outreachEvent.create({
      data: { outreachId: outreach.id, type: "OPENED", metadata: "{not valid json" },
    })

    const res = await getEvents(
      new Request("http://localhost/api"),
      { params: Promise.resolve({ id: outreach.id }) }
    )
    expect(res.status).toBe(200)

    const { events } = await res.json()
    expect(events).toHaveLength(1)
    expect(events[0].metadata).toBeNull()
  })

  it("parses valid metadata normally", async () => {
    const { outreach } = await outreachFor("valid-meta@test.local")
    await db.outreachEvent.create({
      data: {
        outreachId: outreach.id,
        type: "OPENED",
        metadata: JSON.stringify({ userAgent: "test" }),
      },
    })

    const res = await getEvents(
      new Request("http://localhost/api"),
      { params: Promise.resolve({ id: outreach.id }) }
    )
    const { events } = await res.json()
    expect(events[0].metadata).toEqual({ userAgent: "test" })
  })

  it("does not leak another user's events", async () => {
    const { outreach } = await outreachFor("private@test.local")
    const intruder = await createUser("events-intruder@test.local")
    await authAs(intruder)

    const res = await getEvents(
      new Request("http://localhost/api"),
      { params: Promise.resolve({ id: outreach.id }) }
    )
    expect(res.status).toBe(404)
  })
})

describe("email webhook authentication", () => {
  const body = { outreachId: "does-not-exist", event: "delivered" }

  it("rejects requests without a secret", async () => {
    const res = await emailWebhook(post(body))
    expect(res.status).toBe(401)
  })

  it("rejects a wrong secret", async () => {
    const res = await emailWebhook(
      new Request("http://localhost/api/webhooks/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-webhook-secret": "nope" },
        body: JSON.stringify(body),
      })
    )
    expect(res.status).toBe(401)
  })

  it("accepts the configured secret and records the event", async () => {
    const user = await createUser("webhook@test.local")
    const { outreach } = await (async () => {
      const lead = await makeLead(user.id, { email: "target@test.local" })
      const o = await db.outreach.create({
        data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
      })
      return { lead, outreach: o }
    })()

    const signedBody = JSON.stringify({ outreachId: outreach.id, event: "delivered" })
    const timestamp = String(Date.now())
    const signature = createHmac("sha256", process.env.EMAIL_WEBHOOK_SECRET!)
      .update(`${timestamp}.${signedBody}`)
      .digest("hex")

    const res = await emailWebhook(
      new Request("http://localhost/api/webhooks/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature": `sha256=${signature}`,
          "x-webhook-timestamp": timestamp,
        },
        body: signedBody,
      })
    )

    expect(res.status).toBe(200)
    const events = await db.outreachEvent.findMany({ where: { outreachId: outreach.id } })
    expect(events.map((e) => e.type)).toContain("DELIVERED")
    expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).deliveredAt).not.toBeNull()
  })

  it("rejects the legacy static secret header", async () => {
    const res = await emailWebhook(
      new Request("http://localhost/api/webhooks/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-webhook-secret": "test-webhook-secret" },
        body: JSON.stringify(body),
      })
    )
    expect(res.status).toBe(401)
  })

  it("rejects a correctly signed request whose body was tampered with", async () => {
    const timestamp = String(Date.now())
    const signature = createHmac("sha256", process.env.EMAIL_WEBHOOK_SECRET!)
      .update(`${timestamp}.${JSON.stringify(body)}`)
      .digest("hex")

    const res = await emailWebhook(
      new Request("http://localhost/api/webhooks/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature": `sha256=${signature}`,
          "x-webhook-timestamp": timestamp,
        },
        body: JSON.stringify({ outreachId: "tampered", event: "bounced" }),
      })
    )
    expect(res.status).toBe(401)
  })
})
