jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb, setToken } from "./helpers/db"
import { GET as getAdmin } from "@/app/api/admin/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

async function seedAdmin() {
  const admin = await createUser("admin@test.local")
  await db.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } })
  await authAs(admin)
  return admin
}

async function seedWonLead(userId: string, revenue: number) {
  const provider = await db.businessProvider.upsert({
    where: { id: "admin-provider" },
    update: {},
    create: { id: "admin-provider", name: "Admin" },
  })
  const business = await db.business.create({
    data: { name: `Biz ${Math.random()}`, providerId: provider.id, providerBusinessId: `p-${Math.random()}` },
  })
  return db.lead.create({ data: { userId, businessId: business.id, status: "WON", revenue } })
}

describe("admin dashboard", () => {
  it("requires an admin role", async () => {
    const user = await createUser("regular@test.local")
    await authAs(user)

    const res = await getAdmin()
    expect(res.status).toBe(403)
  })

  it("re-checks the role against the database, not just the token", async () => {
    const user = await createUser("demoted@test.local")
    await authAs(user)
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } })
    expect((await getAdmin()).status).toBe(200)

    await db.user.update({ where: { id: user.id }, data: { role: "USER" } })
    expect((await getAdmin()).status).toBe(403)
  })

  it("rejects anonymous and invalid tokens", async () => {
    setToken("")
    expect((await getAdmin()).status).toBe(403)

    setToken("not-a-jwt")
    expect((await getAdmin()).status).toBe(403)
  })

  it("returns revenue as a number, not a Decimal string", async () => {
    const admin = await seedAdmin()
    await seedWonLead(admin.id, 1234567.89)

    const body = await (await getAdmin()).json()
    expect(typeof body.stats.revenue).toBe("number")
    expect(body.stats.revenue).toBeCloseTo(1234567.89, 2)
  })

  it("keeps large revenue formattable for display", async () => {
    const admin = await seedAdmin()
    await seedWonLead(admin.id, 1234567.89)

    const body = await (await getAdmin()).json()
    expect(body.stats.revenue.toLocaleString()).toBe("1,234,567.89")
  })

  it("returns zero revenue as a number when nothing is won", async () => {
    await seedAdmin()
    const body = await (await getAdmin()).json()
    expect(body.stats.revenue).toBe(0)
    expect(typeof body.stats.revenue).toBe("number")
  })

  it("counts leads and outreach by status", async () => {
    const admin = await seedAdmin()
    await seedWonLead(admin.id, 100)

    const body = await (await getAdmin()).json()
    const won = body.leadsByStatus.find((s: { status: string }) => s.status === "WON")
    expect(won.count).toBe(1)
    expect(body.stats.wonLeads).toBe(1)
  })

  it("lists recent users for the admin", async () => {
    await seedAdmin()
    await createUser("recent@test.local")

    const body = await (await getAdmin()).json()
    expect(body.recentUsers.length).toBeGreaterThan(0)
  })
})
