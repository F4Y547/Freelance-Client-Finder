jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import fs from "fs"
import path from "path"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as listTemplates, POST as createTemplate } from "@/app/api/outreach/templates/route"
import {
  PATCH as patchTemplate,
  DELETE as deleteTemplate,
} from "@/app/api/outreach/templates/[id]/route"

const OUTREACH_PAGE = path.join(process.cwd(), "src", "app", "(dashboard)", "outreach", "page.tsx")

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

async function signIn() {
  const user = await createUser(`tpl-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedTemplate(userId: string, name = "Intro") {
  return db.emailTemplate.create({
    data: {
      userId,
      name,
      type: "INITIAL",
      subject: "Hello",
      body: "Hi there",
    },
  })
}

describe("email template management", () => {
  it("deletes a template", async () => {
    const user = await signIn()
    const template = await seedTemplate(user.id)

    const res = await deleteTemplate(
      new Request("http://localhost/api", { method: "DELETE" }),
      byId(template.id)
    )
    expect(res.status).toBe(200)
    expect(await db.emailTemplate.count({ where: { userId: user.id } })).toBe(0)
  })

  it("never deletes another user's template", async () => {
    const owner = await createUser("tpl-owner@test.local")
    const template = await seedTemplate(owner.id)
    await signIn()

    const res = await deleteTemplate(
      new Request("http://localhost/api", { method: "DELETE" }),
      byId(template.id)
    )
    expect(res.status).toBe(404)
    expect(await db.emailTemplate.count({ where: { id: template.id } })).toBe(1)
  })

  it("updates a template", async () => {
    const user = await signIn()
    const template = await seedTemplate(user.id)

    const res = await patchTemplate(
      new Request("http://localhost/api", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: "Updated subject" }),
      }),
      byId(template.id)
    )
    expect(res.status).toBe(200)
    expect((await res.json()).template.subject).toBe("Updated subject")
  })

  it("lists only the caller's templates", async () => {
    const mine = await createUser("tpl-mine@test.local")
    await authAs(mine)
    await seedTemplate(mine.id, "Mine")
    const other = await createUser("tpl-other@test.local")
    await seedTemplate(other.id, "Theirs")

    const { templates } = await (await listTemplates()).json()
    expect(templates).toHaveLength(1)
    expect(templates[0].name).toBe("Mine")
  })

  it("validates template creation", async () => {
    await signIn()
    const res = await createTemplate(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "", subject: "", body: "", type: "NOPE" }),
      })
    )
    expect(res.status).toBe(400)
  })

  it("requires auth for deletion", async () => {
    const user = await signIn()
    const template = await seedTemplate(user.id)
    const { setToken } = require("./helpers/db")
    setToken("")

    const res = await deleteTemplate(
      new Request("http://localhost/api", { method: "DELETE" }),
      byId(template.id)
    )
    expect(res.status).toBe(401)
    expect(await db.emailTemplate.count({ where: { id: template.id } })).toBe(1)
  })
})

describe("outreach page calls endpoints that exist", () => {
  const source = () => fs.readFileSync(OUTREACH_PAGE, "utf8")

  it("deletes through the [id] route, not a query string on the collection", () => {
    const text = source()
    expect(text).toContain("`/api/outreach/templates/${id}`")
    expect(text).not.toContain("/api/outreach/templates?id=")
  })

  it("surfaces delete failures instead of failing silently", () => {
    const text = source()
    const handler = text.slice(text.indexOf("async function handleDelete"))
    expect(handler).toContain("res.ok")
    expect(handler).toContain("Failed to delete")
  })
})
