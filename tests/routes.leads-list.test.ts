jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as listLeads } from "@/app/api/leads/route"
import { PATCH as patchLeadById } from "@/app/api/leads/[id]/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const get = (query: string) => new Request(`http://localhost/api/leads?${query}`)

async function signIn() {
  const user = await createUser(`list-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedLeads(userId: string, count: number, archived: boolean) {
  const provider = await db.businessProvider.upsert({
    where: { id: "list-provider" },
    update: {},
    create: { id: "list-provider", name: "List" },
  })
  for (let i = 0; i < count; i++) {
    const business = await db.business.create({
      data: { name: `Biz ${i}`, providerId: provider.id, providerBusinessId: `p-${i}-${archived}` },
    })
    await db.lead.create({ data: { userId, businessId: business.id, archived } })
  }
}

describe("server-side search", () => {
  async function seedNamed(userId: string, names: string[]) {
    const provider = await db.businessProvider.upsert({
      where: { id: "list-provider" },
      update: {},
      create: { id: "list-provider", name: "List" },
    })
    for (const [index, name] of names.entries()) {
      const business = await db.business.create({
        data: { name, providerId: provider.id, providerBusinessId: `named-${index}-${name}` },
      })
      await db.lead.create({ data: { userId, businessId: business.id } })
    }
  }

  it("finds a lead beyond the first page", async () => {
    const user = await signIn()
    await seedNamed(user.id, Array.from({ length: 150 }, (_, i) => `Company ${i}`))
    await seedNamed(user.id, ["Needle Agency"])

    const body = await (await listLeads(get("q=Needle"))).json()
    expect(body.total).toBe(1)
    expect(body.leads[0].business.name).toBe("Needle Agency")
  })

  it("searches case-insensitively", async () => {
    const user = await signIn()
    await seedNamed(user.id, ["Riverside Dental"])

    expect((await (await listLeads(get("q=riverside"))).json()).total).toBe(1)
    expect((await (await listLeads(get("q=RIVERSIDE"))).json()).total).toBe(1)
    expect((await (await listLeads(get("q=DeNtAl"))).json()).total).toBe(1)
  })

  it("matches partial names", async () => {
    const user = await signIn()
    await seedNamed(user.id, ["Bright Smile Dental Care", "Northside Bakery"])

    const body = await (await listLeads(get("q=Smile"))).json()
    expect(body.total).toBe(1)
    expect(body.leads[0].business.name).toBe("Bright Smile Dental Care")
  })

  it("returns everything for a blank query", async () => {
    const user = await signIn()
    await seedNamed(user.id, ["A", "B", "C"])

    expect((await (await listLeads(get("q="))).json()).total).toBe(3)
    expect((await (await listLeads(get("q=%20%20"))).json()).total).toBe(3)
  })

  it("returns nothing when no business matches", async () => {
    const user = await signIn()
    await seedNamed(user.id, ["Alpha"])

    const body = await (await listLeads(get("q=Zzzz"))).json()
    expect(body.total).toBe(0)
    expect(body.leads).toEqual([])
  })

  it("combines with the archived filter", async () => {
    const user = await signIn()
    const provider = await db.businessProvider.upsert({
      where: { id: "list-provider" },
      update: {},
      create: { id: "list-provider", name: "List" },
    })
    const active = await db.business.create({
      data: { name: "Active Co", providerId: provider.id, providerBusinessId: "s-active" },
    })
    const archivedBiz = await db.business.create({
      data: { name: "Archived Co", providerId: provider.id, providerBusinessId: "s-archived" },
    })
    await db.lead.create({ data: { userId: user.id, businessId: active.id, archived: false } })
    await db.lead.create({ data: { userId: user.id, businessId: archivedBiz.id, archived: true } })

    expect((await (await listLeads(get("q=Co&archived=0"))).json()).total).toBe(1)
    expect((await (await listLeads(get("q=Co&archived=1"))).json()).total).toBe(1)
    expect((await (await listLeads(get("q=Co"))).json()).total).toBe(2)
  })

  it("never searches another user's leads", async () => {
    const owner = await createUser("search-owner@test.local")
    await seedNamed(owner.id, ["Confidential Client"])
    await signIn()

    const body = await (await listLeads(get("q=Confidential"))).json()
    expect(body.total).toBe(0)
  })
})

describe("archived filtering happens server-side", () => {
  it("returns only unarchived leads by default when asked", async () => {
    const user = await signIn()
    await seedLeads(user.id, 3, false)
    await seedLeads(user.id, 5, true)

    const body = await (await listLeads(get("archived=0"))).json()
    expect(body.total).toBe(3)
    expect(body.leads).toHaveLength(3)
    expect(body.leads.every((l: { archived: boolean }) => l.archived === false)).toBe(true)
  })

  it("returns only archived leads when asked", async () => {
    const user = await signIn()
    await seedLeads(user.id, 3, false)
    await seedLeads(user.id, 5, true)

    const body = await (await listLeads(get("archived=1"))).json()
    expect(body.total).toBe(5)
    expect(body.leads.every((l: { archived: boolean }) => l.archived === true)).toBe(true)
  })

  it("still returns everything when no filter is supplied", async () => {
    const user = await signIn()
    await seedLeads(user.id, 3, false)
    await seedLeads(user.id, 5, true)

    const body = await (await listLeads(get(""))).json()
    expect(body.total).toBe(8)
  })

  it("keeps totals consistent with the filtered page", async () => {
    const user = await signIn()
    await seedLeads(user.id, 4, true)
    await seedLeads(user.id, 2, false)

    const body = await (await listLeads(get("archived=0&pageSize=1"))).json()
    expect(body.total).toBe(2)
    expect(body.leads).toHaveLength(1)
  })

  it("does not show archived leads occupying the unarchived page", async () => {
    const user = await signIn()
    // Batch the seed: a remote test database makes 300 individual round trips
    // slow enough to time out this test.
    const provider = await db.businessProvider.upsert({
      where: { id: "list-provider" },
      update: {},
      create: { id: "list-provider", name: "List" },
    })
    const keys = Array.from({ length: 100 }, (_, i) => `old-${i}`)
    await db.business.createMany({
      data: keys.map((key, i) => ({
        name: `Old ${i}`,
        providerId: provider.id,
        providerBusinessId: key,
      })),
    })
    const oldBusinesses = await db.business.findMany({
      where: { providerBusinessId: { in: keys } },
      select: { id: true },
    })
    await db.lead.createMany({
      data: oldBusinesses.map((business) => ({
        userId: user.id,
        businessId: business.id,
        archived: true,
      })),
    })
    await seedLeads(user.id, 2, false)

    const body = await (await listLeads(get("archived=0&pageSize=100"))).json()
    expect(body.total).toBe(2)
    expect(body.leads.map((l: { business: { name: string } }) => l.business.name).sort()).toEqual([
      "Biz 0",
      "Biz 1",
    ])
  })

  it("combines with the status filter", async () => {
    const user = await signIn()
    const provider = await db.businessProvider.upsert({
      where: { id: "list-provider" },
      update: {},
      create: { id: "list-provider", name: "List" },
    })
    const business = await db.business.create({
      data: { name: "Won", providerId: provider.id, providerBusinessId: "won-1" },
    })
    await db.lead.create({ data: { userId: user.id, businessId: business.id, status: "WON" } })
    await seedLeads(user.id, 2, false)

    const body = await (await listLeads(get("archived=0&status=WON"))).json()
    expect(body.total).toBe(1)
    expect(body.leads[0].status).toBe("WON")
  })

  it("archives and unarchives through the lead endpoint", async () => {
    const user = await signIn()
    await seedLeads(user.id, 1, false)

    const body = await (await listLeads(get("archived=0"))).json()
    const leadId = body.leads[0].id

    const archived = await patchLeadById(
      new Request("http://localhost/api", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: true }),
      }),
      { params: Promise.resolve({ id: leadId }) }
    )
    expect(archived.status).toBe(200)

    expect((await (await listLeads(get("archived=0"))).json()).total).toBe(0)
    expect((await (await listLeads(get("archived=1"))).json()).total).toBe(1)
  })

  it("never exposes another user's archived leads", async () => {
    const owner = await createUser("archive-owner@test.local")
    await seedLeads(owner.id, 2, true)
    await signIn()

    const body = await (await listLeads(get("archived=1"))).json()
    expect(body.total).toBe(0)
  })
})
