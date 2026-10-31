jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as createTask, PATCH as patchTask, DELETE as deleteTask } from "@/app/api/tasks/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

async function seedLead() {
  const user = await createUser(`task-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.upsert({
    where: { id: "task-provider" },
    update: {},
    create: { id: "task-provider", name: "Task" },
  })
  const business = await db.business.create({
    data: { name: "Task Biz", providerId: provider.id, providerBusinessId: `task-${Math.random()}` },
  })
  const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })
  return { user, lead }
}

const post = (body: unknown) =>
  createTask(
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  )

const patch = (id: string, body: unknown) =>
  patchTask(
    new Request(`http://localhost/api?id=${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  )

const del = (id: string) =>
  deleteTask(new Request(`http://localhost/api?id=${id}`, { method: "DELETE" }))

async function createTaskFor(leadId: string, dueDate?: string) {
  const res = await post({ leadId, title: "Call them", ...(dueDate ? { dueDate } : {}) })
  expect(res.status).toBe(201)
  return (await res.json()).task
}

describe("task due dates can be set, changed, and cleared", () => {
  it("accepts an explicit null to clear a due date", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id, "2026-04-01T10:00:00.000Z")
    expect(task.dueDate).toBeTruthy()

    const res = await patch(task.id, { dueDate: null })
    expect(res.status).toBe(200)

    const row = await db.task.findUniqueOrThrow({ where: { id: task.id } })
    expect(row.dueDate).toBeNull()
  })

  it("still rejects a malformed date instead of storing Invalid Date", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id)

    const res = await patch(task.id, { dueDate: "not-a-date" })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBeTruthy()
  })

  it("leaves the due date alone when other fields change", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id, "2026-05-20T12:00:00.000Z")

    await patch(task.id, { title: "Renamed" })

    const row = await db.task.findUniqueOrThrow({ where: { id: task.id } })
    expect(row.title).toBe("Renamed")
    expect(row.dueDate?.toISOString()).toBe("2026-05-20T12:00:00.000Z")
  })

  it("moves a due date without touching completion state", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id, "2026-06-01T09:00:00.000Z")
    await patch(task.id, { completed: true })

    await patch(task.id, { dueDate: "2026-06-15T09:00:00.000Z" })

    const row = await db.task.findUniqueOrThrow({ where: { id: task.id } })
    expect(row.completed).toBe(true)
    expect(row.dueDate?.toISOString()).toBe("2026-06-15T09:00:00.000Z")
  })

  it("keeps the due date settable on creation", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id, "2026-07-04T08:30:00.000Z")
    expect(task.dueDate).toBeTruthy()
  })

  it("does not let one user clear another user's task due date", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id, "2026-08-01T08:00:00.000Z")

    const intruder = await createUser("task-intruder@test.local")
    await authAs(intruder)

    const res = await patch(task.id, { dueDate: null })
    expect(res.status).toBe(404)
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).dueDate).toBeTruthy()
  })

  it("does not let one user delete another user's task", async () => {
    const { lead } = await seedLead()
    const task = await createTaskFor(lead.id)

    const intruder = await createUser("task-intruder-2@test.local")
    await authAs(intruder)

    expect((await del(task.id)).status).toBe(404)
    expect(await db.task.count({ where: { id: task.id } })).toBe(1)
  })
})
