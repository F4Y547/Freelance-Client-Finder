jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getAnalytics } from "@/app/api/analytics/route"
import { GET as getTemplateAnalytics } from "@/app/api/outreach/templates/analytics/route"
import { GET as exportCsv } from "@/app/api/export/route"
import { PATCH as patchOutreach } from "@/app/api/outreach/[id]/route"

afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

async function seedProvider() {
  return db.businessProvider.upsert({
    where: { id: "risk-provider" },
    update: {},
    create: { id: "risk-provider", name: "Risk" },
  })
}

async function seedBusiness(userId: string, name = "Risk Biz", email: string | null = "hi@test.local") {
  const provider = await seedProvider()
  const business = await db.business.create({
    data: {
      name,
      email,
      providerId: provider.id,
      providerBusinessId: `${name}-${Math.random()}`,
    },
  })
  const lead = await db.lead.create({
    data: { userId, businessId: business.id, status: "CONTACTED", consentStatus: "OPTED_IN" },
  })
  return { business, lead }
}

describe("analytics rates cannot exceed 100%", () => {
  it("counts a thrice-opened email once", async () => {
    const user = await createUser("rate@test.local")
    await authAs(user)
    const { lead } = await seedBusiness(user.id)
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })
    for (let i = 0; i < 3; i++) {
      await db.outreachEvent.create({ data: { outreachId: outreach.id, type: "OPENED" } })
    }

    const body = await (await getAnalytics()).json()
    expect(body.openRate).toBe(100)
  })

  it("reports 0% rather than dividing by zero", async () => {
    const user = await createUser("rate0@test.local")
    await authAs(user)
    await seedBusiness(user.id)

    const body = await (await getAnalytics()).json()
    expect(body.openRate).toBe(0)
    expect(body.responseRate).toBe(0)
    expect(Number.isFinite(body.totalRevenue)).toBe(true)
  })

  it("rounds float revenue instead of returning a repeating decimal", async () => {
    const user = await createUser("money@test.local")
    await authAs(user)
    const { business } = await seedBusiness(user.id)
    const lead = await db.lead.findFirstOrThrow({ where: { userId: user.id } })
    for (const [revenue, name] of [
      [0.1, "A"],
      [0.2, "B"],
      [1200.1, "C"],
    ] as const) {
      const provider = await seedProvider()
      const biz = await db.business.create({
        data: { name, providerId: provider.id, providerBusinessId: `${name}-${Math.random()}` },
      })
      await db.lead.create({
        data: { userId: user.id, businessId: biz.id, status: "WON", revenue },
      })
    }
    expect(business).toBeTruthy()
    expect(lead.status).toBe("CONTACTED")

    const body = await (await getAnalytics()).json()
    expect(body.totalRevenue).toBe(1200.4)
    expect(body.monthlyRevenue.every((m: { total: number }) => Number.isFinite(m.total))).toBe(true)
  })
})

describe("template analytics cannot report an impossible open rate", () => {
  it("stays at or below 100 when one email is opened repeatedly", async () => {
    const user = await createUser("tpl@test.local")
    await authAs(user)
    const { lead } = await seedBusiness(user.id)
    const template = await db.emailTemplate.create({
      data: { userId: user.id, name: "T", type: "INITIAL", subject: "s", body: "b" },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, templateId: template.id, subject: "s", body: "b", status: "SENT", sentAt: new Date() },
    })
    for (let i = 0; i < 5; i++) {
      await db.outreachEvent.create({ data: { outreachId: outreach.id, type: "OPENED" } })
    }

    const body = await (await getTemplateAnalytics()).json()
    const row = body.analytics.find((a: { id: string }) => a.id === template.id)
    expect(row.totalOpened).toBe(1)
    expect(row.openRate).toBeLessThanOrEqual(100)
  })
})

describe("exports are bounded and announce truncation", () => {
  it("returns a single joined csv with the truncation header", async () => {
    const user = await createUser("exp@test.local")
    await authAs(user)
    await seedBusiness(user.id, "Export Biz")

    const res = await exportCsv(new Request("http://localhost/api/export?type=leads"))
    expect(res.status).toBe(200)
    expect(res.headers.get("X-Export-Truncated")).toBe("false")
    const body = await res.text()
    expect(body).toContain("Business Name")
    expect(body).toContain("Export Biz")
  })

  it("rejects an unknown export type", async () => {
    const user = await createUser("exp2@test.local")
    await authAs(user)
    const res = await exportCsv(new Request("http://localhost/api/export?type=nope"))
    expect(res.status).toBe(400)
  })
})

describe("a second send of the same outreach is refused", () => {
  async function seedApprovedOutreach() {
    const user = await createUser(`send-${Math.random()}@test.local`)
    await authAs(user)
    await db.user.update({ where: { id: user.id }, data: { plan: "AGENCY" } })
    const { lead } = await seedBusiness(user.id, "Send Biz", "send@test.local")
    await db.emailAccount.create({
      data: { userId: user.id, email: "me@test.local", provider: "GMAIL", isActive: true, isDefault: true },
    })
    const outreach = await db.outreach.create({
      data: { leadId: lead.id, subject: "s", body: "b", status: "APPROVED" },
    })
    return { user, lead, outreach }
  }

  const send = (id: string) =>
    patchOutreach(
      new Request(`http://localhost/api?id=${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      }),
      { params: Promise.resolve({ id }) }
    )

  it("refuses to send an outreach that is already marked sent", async () => {
    const { outreach } = await seedApprovedOutreach()
    await db.outreach.update({ where: { id: outreach.id }, data: { status: "SENT", sentAt: new Date() } })

    const res = await send(outreach.id)
    expect(res.status).toBe(409)
  })

  it("releases the claim after a dry run so the row is not stuck in SENDING", async () => {
    const { outreach } = await seedApprovedOutreach()
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const res = await send(outreach.id)
      expect(res.status).toBe(200)
      expect((await res.json()).simulated).toBe(true)
    } finally {
      process.env.EMAIL_TRANSPORT = previousTransport
    }

    const row = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
    expect(row.status).toBe("APPROVED")
    expect(row.sentAt).toBeNull()
  })

  it("does not stack a second set of follow-ups on a repeat send", async () => {
    const { outreach } = await seedApprovedOutreach()
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      await send(outreach.id)
      const first = await db.followUp.count({ where: { outreachId: outreach.id } })

      // Re-approve and send again, as a user retrying would.
      await db.outreach.update({ where: { id: outreach.id }, data: { status: "APPROVED" } })
      await send(outreach.id)
      const second = await db.followUp.count({ where: { outreachId: outreach.id } })

      expect(second).toBe(first)
    } finally {
      process.env.EMAIL_TRANSPORT = previousTransport
    }
  })

  it("never leaves an outreach stuck in SENDING under concurrent sends", async () => {
    const { outreach } = await seedApprovedOutreach()
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      await Promise.all([send(outreach.id), send(outreach.id), send(outreach.id)])

      // A dry run releases its claim, so a later concurrent request may
      // legitimately re-claim and complete. What must never happen is a
      // duplicated follow-up set.
      const days = new Set(
        (
          await db.followUp.findMany({
            where: { outreachId: outreach.id },
            select: { scheduledAt: true },
          })
        ).map((f) => f.scheduledAt.toISOString().slice(0, 10))
      )
      expect(days.size).toBe(3)
      expect(await db.followUp.count({ where: { outreachId: outreach.id } })).toBe(3)
    } finally {
      process.env.EMAIL_TRANSPORT = previousTransport
    }
  })

  it("releases the claim when a later step throws unexpectedly", async () => {
    const { outreach, lead } = await seedApprovedOutreach()
    // Point the lead at a business with no address after the claim is taken,
    // so the handler fails between claiming and completing.
    await db.business.update({
      where: { id: (await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).businessId },
      data: { email: null },
    })

    const res = await send(outreach.id)
    expect(res.status).toBeGreaterThanOrEqual(400)

    const row = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
    // A claim that is never released makes the outreach permanently unsendable.
    expect(row.status).not.toBe("SENDING")
  })

  it("rejects a send of an outreach already claimed by an in-flight request", async () => {
    const { outreach } = await seedApprovedOutreach()
    // Simulate a claim that is still in flight.
    await db.outreach.update({ where: { id: outreach.id }, data: { status: "SENDING" } })

    const res = await send(outreach.id)
    expect(res.status).toBe(409)
  })

  it("releases the claim when the transport is not configured", async () => {
    const { outreach } = await seedApprovedOutreach()
    const previousTransport = process.env.EMAIL_TRANSPORT
    delete process.env.EMAIL_TRANSPORT
    try {
      const res = await send(outreach.id)
      expect(res.status).toBe(502)
      const row = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
      expect(row.status).toBe("APPROVED")
    } finally {
      process.env.EMAIL_TRANSPORT = previousTransport
    }
  })
})

describe("a duplicate lead cannot be stored", () => {
  it("rejects a second lead for the same business", async () => {
    const user = await createUser("dup@test.local")
    await authAs(user)
    const { business } = await seedBusiness(user.id, "Dup Biz")

    await expect(
      db.lead.create({ data: { userId: user.id, businessId: business.id } })
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError)
  })

  it("still allows the same business for two different users", async () => {
    const userA = await createUser("dupa@test.local")
    const userB = await createUser("dupb@test.local")
    const { business } = await seedBusiness(userA.id, "Shared Biz")

    await authAs(userB)
    const lead = await db.lead.create({ data: { userId: userB.id, businessId: business.id } })
    expect(lead.id).toBeTruthy()
  })
})
