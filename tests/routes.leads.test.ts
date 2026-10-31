jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import {
  PATCH as patchLead,
  DELETE as deleteLead,
  GET as getLead,
} from "@/app/api/leads/[id]/route"
import { PATCH as patchNotes } from "@/app/api/leads/[id]/notes/route"
import {
  POST as addTag,
  DELETE as removeTag,
  GET as getTags,
} from "@/app/api/leads/[id]/tags/route"
import { GET as getTasks, POST as createTask, PATCH as updateTask, DELETE as deleteTask } from "@/app/api/tasks/route"
import { GET as getSuppression, POST as addSuppression } from "@/app/api/admin/suppression/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const json = (method: string, url: string, body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

async function makeLead(userId: string, status = "DRAFT") {
  const provider = await db.businessProvider.upsert({
    where: { id: "leads-provider" },
    update: {},
    create: { id: "leads-provider", name: "Leads" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      email: `b${Math.random()}@test.local`,
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  return db.lead.create({ data: { userId, businessId: business.id, status } })
}

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

describe("lead updates", () => {
  it("records status history and timestamps on transitions", async () => {
    const user = await createUser("lead-status@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await patchLead(json("PATCH", "/api/leads/x", { status: "CONTACTED" }), byId(lead.id))
    expect(res.status).toBe(200)

    const stored = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    expect(stored.status).toBe("CONTACTED")
    expect(stored.contactedAt).not.toBeNull()

    const history = await db.leadStatusHistory.findMany({ where: { leadId: lead.id } })
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ fromStatus: "DRAFT", toStatus: "CONTACTED" })
  })

  it("rejects an unknown status", async () => {
    const user = await createUser("lead-invalid@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await patchLead(json("PATCH", "/api/leads/x", { status: "NONSENSE" }), byId(lead.id))
    expect(res.status).toBe(400)
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
    expect(await db.leadStatusHistory.count({ where: { leadId: lead.id } })).toBe(0)
  })

  it("does not write history when the status is unchanged", async () => {
    const user = await createUser("lead-same@test.local")
    await authAs(user)
    const lead = await makeLead(user.id, "QUALIFIED")

    const res = await patchLead(json("PATCH", "/api/leads/x", { status: "QUALIFIED" }), byId(lead.id))
    expect(res.status).toBe(200)
    expect(await db.leadStatusHistory.count({ where: { leadId: lead.id } })).toBe(0)
  })

  it("blocks another user from reading, editing or deleting", async () => {
    const victim = await createUser("lead-victim@test.local")
    const lead = await makeLead(victim.id)
    const attacker = await createUser("lead-attacker@test.local")
    await authAs(attacker)

    const read = await getLead(json("GET", `/api/leads/${lead.id}`), byId(lead.id))
    const edit = await patchLead(json("PATCH", "/api/leads/x", { status: "WON" }), byId(lead.id))
    const remove = await deleteLead(json("DELETE", `/api/leads/${lead.id}`), byId(lead.id))

    expect(read.status).toBe(404)
    expect(edit.status).toBe(404)
    expect(remove.status).toBe(404)
    expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
  })

  it("stores tags without corrupting the JSON column and appends timestamped notes", async () => {
    const user = await createUser("lead-tags@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const firstNote = await patchNotes(json("PATCH", "/api/leads/x", { notes: "Called on Tuesday" }), byId(lead.id))
    expect(firstNote.status).toBe(200)
    const secondNote = await patchNotes(json("PATCH", "/api/leads/x", { notes: "Left voicemail" }), byId(lead.id))
    expect(secondNote.status).toBe(200)

    const tagRes = await patchLead(json("PATCH", "/api/leads/x", { tags: ["hot", "enterprise"] }), byId(lead.id))
    expect(tagRes.status).toBe(200)

    const stored = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    expect(stored.notes).toMatch(/^\[\d{4}-\d{2}-\d{2}T[\d:.]+Z\] Called on Tuesday\n\n\[/)
    expect(stored.notes).toContain("Left voicemail")
    expect(typeof stored.tags).toBe("string")
    expect(JSON.parse(stored.tags)).toEqual(["hot", "enterprise"])
  })

  it("adds and removes tags through the dedicated routes", async () => {
    const user = await createUser("tag-routes@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const add = await addTag(json("POST", "/api/leads/x", { tag: "warm" }), byId(lead.id))
    expect(add.status).toBe(200)
    expect(JSON.parse((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).tags)).toEqual(["warm"])

    const del = await removeTag(json("DELETE", "/api/leads/x", { tag: "warm" }), byId(lead.id))
    expect(del.status).toBe(200)
    expect(JSON.parse((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).tags)).toEqual([])

    const list = await (await getTags(json("GET", `/api/leads/${lead.id}/tags`), byId(lead.id))).json()
    expect(list.tags).toEqual([])
  })
})

describe("lead deletion", () => {
  it("removes the lead and its dependent records", async () => {
    const user = await createUser("lead-delete@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)
    await db.task.create({ data: { leadId: lead.id, title: "Call" } })
    await db.followUp.create({ data: { leadId: lead.id, scheduledAt: new Date() } })

    const res = await deleteLead(json("DELETE", `/api/leads/${lead.id}`), byId(lead.id))
    expect(res.status).toBe(200)
    expect(await db.lead.findUnique({ where: { id: lead.id } })).toBeNull()
    expect(await db.task.count({ where: { leadId: lead.id } })).toBe(0)
    expect(await db.followUp.count({ where: { leadId: lead.id } })).toBe(0)
  })
})

describe("tasks", () => {
  it("creates, lists, completes and deletes a task", async () => {
    const user = await createUser("tasks@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const created = await createTask(json("POST", "/api/tasks", { leadId: lead.id, title: "Send proposal" }))
    expect(created.status).toBe(201)
    const task = (await created.json()).task

    const listed = await (await getTasks(json("GET", `/api/tasks?leadId=${lead.id}`))).json()
    expect(listed.tasks).toHaveLength(1)

    const completed = await updateTask(json("PATCH", `/api/tasks?id=${task.id}`, { completed: true }))
    expect(completed.status).toBe(200)
    expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).completed).toBe(true)

    const removed = await deleteTask(json("DELETE", `/api/tasks?id=${task.id}`))
    expect(removed.status).toBe(200)
    expect(await db.task.findUnique({ where: { id: task.id } })).toBeNull()
  })

  it("refuses to attach a task to another user's lead", async () => {
    const victim = await createUser("tasks-victim@test.local")
    const lead = await makeLead(victim.id)
    const attacker = await createUser("tasks-attacker@test.local")
    await authAs(attacker)

    const res = await createTask(json("POST", "/api/tasks", { leadId: lead.id, title: "Sneaky" }))
    expect(res.status).toBe(404)
    expect(await db.task.count()).toBe(0)
  })

  it("hides tasks when listing another user's lead", async () => {
    const victim = await createUser("tasks-list-victim@test.local")
    const lead = await makeLead(victim.id)
    await db.task.create({ data: { leadId: lead.id, title: "Private" } })
    const attacker = await createUser("tasks-list-attacker@test.local")
    await authAs(attacker)

    const res = await (await getTasks(json("GET", `/api/tasks?leadId=${lead.id}`))).json()
    expect(res.tasks).toEqual([])
  })

  it("rejects an empty title", async () => {
    const user = await createUser("tasks-invalid@test.local")
    await authAs(user)
    const lead = await makeLead(user.id)

    const res = await createTask(json("POST", "/api/tasks", { leadId: lead.id, title: "" }))
    expect(res.status).toBe(400)
  })
})

describe("suppression list", () => {
  it("adds, lists and de-duplicates emails for the caller", async () => {
    const user = await createUser("suppress@test.local")
    await authAs(user)

    const first = await addSuppression(json("POST", "/api/admin/suppression", { email: "no-reply@spam.test", reason: "bounced" }))
    expect(first.status).toBe(201)

    const duplicate = await addSuppression(json("POST", "/api/admin/suppression", { email: "no-reply@spam.test" }))
    expect(duplicate.status).toBe(409)

    const list = await (await getSuppression()).json()
    expect(list.suppressions).toHaveLength(1)
    expect(list.suppressions[0].email).toBe("no-reply@spam.test")
  })

  it("keeps suppression lists private per user", async () => {
    const victim = await createUser("suppress-victim@test.local")
    await authAs(victim)
    await addSuppression(json("POST", "/api/admin/suppression", { email: "victim@spam.test" }))

    const other = await createUser("suppress-other@test.local")
    await authAs(other)
    const list = await (await getSuppression()).json()
    expect(list.suppressions).toEqual([])
  })
})
