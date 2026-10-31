jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getAudit } from "@/app/api/admin/audit/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

async function seedLogs(count: number) {
  const user = await createUser(`audit-${Math.random()}@test.local`)
  await authAs(user)
  await db.auditLog.createMany({
    data: Array.from({ length: count }, (_, index) => ({
      userId: user.id,
      action: `ACTION_${index}`,
      resource: "lead",
      resourceId: `entity-${index}`,
      createdAt: new Date(2026, 0, 1 + index),
    })),
  })
  return user
}

const fetchAudit = (query: string) => getAudit(new Request(`http://localhost/api/admin/audit?${query}`))

describe("admin audit pagination survives hostile query params", () => {
  it("serves page 1 by default", async () => {
    await seedLogs(3)
    const res = await fetchAudit("")
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.logs).toHaveLength(3)
    expect(body.page).toBe(1)
  })

  it.each([
    ["page=abc", "non-numeric page"],
    ["page=0", "zero page"],
    ["page=-4", "negative page"],
    ["page=1.7", "fractional page"],
    ["limit=abc", "non-numeric limit"],
    ["limit=0", "zero limit"],
    ["limit=-10", "negative limit"],
    ["page=abc&limit=abc", "both non-numeric"],
  ])("returns 200 instead of a 500 for %s (%s)", async (query) => {
    await seedLogs(3)
    const res = await fetchAudit(query)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body.logs)).toBe(true)
    expect(body.page).toBeGreaterThanOrEqual(1)
    expect(body.totalPages).toBeGreaterThanOrEqual(1)
  })

  it("paginates normally with valid params", async () => {
    await seedLogs(5)
    const first = await (await fetchAudit("page=1&limit=2")).json()
    expect(first.logs).toHaveLength(2)
    expect(first.total).toBe(5)
    expect(first.totalPages).toBe(3)

    const last = await (await fetchAudit("page=3&limit=2")).json()
    expect(last.logs).toHaveLength(1)
  })

  it("clamps an oversized limit instead of loading everything", async () => {
    await seedLogs(3)
    const res = await fetchAudit("limit=100000")
    expect(res.status).toBe(200)
    expect((await res.json()).logs).toHaveLength(3)
  })

  it("returns an empty page past the end rather than failing", async () => {
    await seedLogs(2)
    const res = await fetchAudit("page=99&limit=50")
    expect(res.status).toBe(200)
    expect((await res.json()).logs).toHaveLength(0)
  })

  it("never returns another user's audit entries", async () => {
    const owner = await createUser("audit-owner@test.local")
    await authAs(owner)
    await db.auditLog.create({ data: { userId: owner.id, action: "LEAD_CREATED", resource: "lead" } })

    const intruder = await createUser("audit-intruder@test.local")
    await authAs(intruder)

    const body = await (await fetchAudit("page=1&limit=50")).json()
    expect(body.logs).toHaveLength(0)
  })
})
