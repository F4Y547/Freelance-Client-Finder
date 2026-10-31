jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { PATCH as patchFollowUp } from "@/app/api/follow-ups/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const patch = (id: string, body: unknown) =>
  patchFollowUp(
    new Request(`http://localhost/api?id=${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  )

async function seedFollowUp(status: "PENDING" | "COMPLETED" = "PENDING") {
  const user = await createUser(`fu-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.upsert({
    where: { id: "fu-provider" },
    update: {},
    create: { id: "fu-provider", name: "FU" },
  })
  const business = await db.business.create({
    data: { name: "FU Biz", providerId: provider.id, providerBusinessId: `fu-${Math.random()}` },
  })
  const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
  const followUp = await db.followUp.create({
    data: {
      leadId: lead.id,
      scheduledAt: new Date("2026-01-05T09:00:00.000Z"),
      status,
      completedAt: status === "COMPLETED" ? new Date("2026-01-04T09:00:00.000Z") : null,
    },
  })
  return { user, followUp }
}

const reload = (id: string) => db.followUp.findUniqueOrThrow({ where: { id } })

describe("follow-up status and completedAt cannot drift apart", () => {
  it("stamps completedAt when a client marks one COMPLETED without a timestamp", async () => {
    const { followUp } = await seedFollowUp()

    const res = await patch(followUp.id, { status: "COMPLETED" })
    expect(res.status).toBe(200)

    const row = await reload(followUp.id)
    expect(row.status).toBe("COMPLETED")
    expect(row.completedAt).toBeInstanceOf(Date)
  })

  it("clears a stale completedAt when a completed follow-up is reopened", async () => {
    const { followUp } = await seedFollowUp("COMPLETED")

    const res = await patch(followUp.id, { status: "PENDING" })
    expect(res.status).toBe(200)

    const row = await reload(followUp.id)
    expect(row.status).toBe("PENDING")
    expect(row.completedAt).toBeNull()
  })

  it("clears completedAt when a completed follow-up is cancelled", async () => {
    const { followUp } = await seedFollowUp("COMPLETED")

    await patch(followUp.id, { status: "CANCELLED" })

    const row = await reload(followUp.id)
    expect(row.status).toBe("CANCELLED")
    expect(row.completedAt).toBeNull()
  })

  it("lets a client clear completedAt explicitly with null", async () => {
    const { followUp } = await seedFollowUp("COMPLETED")

    const res = await patch(followUp.id, { completedAt: null })
    expect(res.status).toBe(200)
    expect((await reload(followUp.id)).completedAt).toBeNull()
  })

  it("honours an explicit completedAt timestamp over the server clock", async () => {
    const { followUp } = await seedFollowUp()
    const when = "2026-02-03T10:15:00.000Z"

    await patch(followUp.id, { status: "COMPLETED", completedAt: when })

    expect((await reload(followUp.id)).completedAt?.toISOString()).toBe(when)
  })

  it("leaves completedAt untouched for a reschedule", async () => {
    const { followUp } = await seedFollowUp("COMPLETED")

    await patch(followUp.id, { scheduledAt: "2026-03-09T08:00:00.000Z" })

    const row = await reload(followUp.id)
    expect(row.status).toBe("COMPLETED")
    expect(row.completedAt?.toISOString()).toBe("2026-01-04T09:00:00.000Z")
  })

  it("does not touch another user's follow-up", async () => {
    const { followUp } = await seedFollowUp()
    await createUser("intruder@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "intruder@test.local" } }))

    const res = await patch(followUp.id, { status: "CANCELLED" })
    expect(res.status).toBe(404)
    expect((await reload(followUp.id)).status).toBe("PENDING")
  })
})
