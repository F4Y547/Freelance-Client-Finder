jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as bulkLeads } from "@/app/api/leads/bulk/route"
import { GET as getHistory } from "@/app/api/leads/[id]/history/route"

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

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

async function signIn() {
  const user = await createUser(`bulk-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedLeads(userId: string, statuses: string[]) {
  const provider = await db.businessProvider.upsert({
    where: { id: "bulk-provider" },
    update: {},
    create: { id: "bulk-provider", name: "Bulk" },
  })
  const created: string[] = []
  for (const [index, status] of statuses.entries()) {
    const business = await db.business.create({
      data: { name: `Biz ${index}`, providerId: provider.id, providerBusinessId: `b-${index}-${status}` },
    })
    const lead = await db.lead.create({ data: { userId, businessId: business.id, status } })
    created.push(lead.id)
  }
  return created
}

const historyFor = async (leadId: string) =>
  (await (await getHistory(new Request("http://localhost/api"), byId(leadId))).json()).history

describe("bulk status updates keep the audit trail honest", () => {
  it("records the real previous status for every lead", async () => {
    const user = await signIn()
    const leads = await seedLeads(user.id, ["DRAFT", "QUALIFIED", "CONTACTED"])

    const res = await bulkLeads(post({ action: "status", status: "WON", leadIds: leads }))
    expect(res.status).toBe(200)
    expect((await res.json()).affected).toBe(3)

    for (const leadId of leads) {
      const history = await historyFor(leadId)
      expect(history).toHaveLength(1)
      expect(history[0].toStatus).toBe("WON")
      expect(history[0].reason).toBe("Bulk status update")
      expect(["DRAFT", "QUALIFIED", "CONTACTED"]).toContain(history[0].fromStatus)
    }
  })

  it("does not record a transition for a lead already in that status", async () => {
    const user = await signIn()
    const [draft, won] = await seedLeads(user.id, ["DRAFT", "WON"])

    const res = await bulkLeads(post({ action: "status", status: "WON", leadIds: [draft, won] }))
    expect((await res.json()).affected).toBe(1)

    expect(await historyFor(draft)).toHaveLength(1)
    expect(await historyFor(won)).toHaveLength(0)
  })

  it("actually changes the statuses it reports", async () => {
    const user = await signIn()
    const leads = await seedLeads(user.id, ["DRAFT", "DRAFT"])

    await bulkLeads(post({ action: "status", status: "CONTACTED", leadIds: leads }))

    const updated = await db.lead.findMany({ where: { id: { in: leads } } })
    expect(updated.every((l) => l.status === "CONTACTED")).toBe(true)
  })

  it("leaves no history behind when a lead is bulk deleted", async () => {
    const user = await signIn()
    const leads = await seedLeads(user.id, ["DRAFT", "DRAFT"])
    await bulkLeads(post({ action: "status", status: "WON", leadIds: leads }))

    await bulkLeads(post({ action: "delete", leadIds: leads }))

    expect(await db.lead.count({ where: { userId: user.id } })).toBe(0)
    expect(await db.leadStatusHistory.count({ where: { leadId: { in: leads } } })).toBe(0)
  })

  it("archiving does not invent status transitions", async () => {
    const user = await signIn()
    const leads = await seedLeads(user.id, ["DRAFT", "DRAFT"])

    const res = await bulkLeads(post({ action: "archive", leadIds: leads }))
    expect((await res.json()).affected).toBe(2)

    for (const leadId of leads) {
      expect(await historyFor(leadId)).toHaveLength(0)
      const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId } })
      expect(lead.archived).toBe(true)
    }
  })

  it("never touches another user's leads or history", async () => {
    const owner = await createUser("bulk-owner@test.local")
    await authAs(owner)
    const leads = await seedLeads(owner.id, ["DRAFT", "DRAFT"])
    await signIn()

    const res = await bulkLeads(post({ action: "status", status: "WON", leadIds: leads }))
    expect(res.status).toBe(404)

    const unchanged = await db.lead.findMany({ where: { id: { in: leads } } })
    expect(unchanged.every((l) => l.status === "DRAFT")).toBe(true)
    expect(await db.leadStatusHistory.count({ where: { leadId: { in: leads } } })).toBe(0)
  })
})
