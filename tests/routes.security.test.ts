jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { safeFilename } from "@/lib/format"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as listAccounts, POST as createAccount } from "@/app/api/email-accounts/route"
import {
  PATCH as patchAccount,
  DELETE as deleteAccount,
} from "@/app/api/email-accounts/[id]/route"
import { GET as exportLead } from "@/app/api/leads/[id]/export/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

async function signIn() {
  const user = await createUser(`acct-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

const SECRET = "super-secret-refresh-token"

async function seedAccount(userId: string, email = "me@test.local") {
  return db.emailAccount.create({
    data: {
      userId,
      provider: "GMAIL",
      email,
      accessToken: "ya29.access-token",
      refreshToken: SECRET,
      isActive: true,
    },
  })
}

describe("email account secrets never leave the server", () => {
  it("omits tokens from the list response", async () => {
    const user = await signIn()
    await seedAccount(user.id)

    const res = await listAccounts()
    expect(res.status).toBe(200)

    const raw = JSON.stringify(await res.json())
    expect(raw).not.toContain(SECRET)
    expect(raw).not.toContain("ya29.access-token")
    expect(raw).not.toContain("accessToken")
    expect(raw).not.toContain("refreshToken")
  })

  it("refuses to touch another user's account", async () => {
    const owner = await createUser("owner@test.local")
    const account = await seedAccount(owner.id)
    await signIn()

    const res = await patchAccount(
      new Request("http://localhost/api", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false }),
      }),
      byId(account.id)
    )
    expect(res.status).toBe(404)
    expect((await db.emailAccount.findUniqueOrThrow({ where: { id: account.id } })).isActive).toBe(true)
  })

  it("refuses to delete another user's account", async () => {
    const owner = await createUser("owner2@test.local")
    const account = await seedAccount(owner.id)
    await signIn()

    const res = await deleteAccount(
      new Request("http://localhost/api", { method: "DELETE" }),
      byId(account.id)
    )
    expect(res.status).toBe(404)
    expect(await db.emailAccount.count({ where: { id: account.id } })).toBe(1)
  })

  it("omits tokens from update responses", async () => {
    const user = await signIn()
    const account = await seedAccount(user.id)

    const res = await patchAccount(
      new Request("http://localhost/api", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      }),
      byId(account.id)
    )
    expect(res.status).toBe(200)

    const raw = JSON.stringify(await res.json())
    expect(raw).not.toContain(SECRET)
    expect(raw).not.toContain("accessToken")
  })

  it("keeps the tokens stored server-side", async () => {
    const user = await signIn()
    const account = await seedAccount(user.id)

    await patchAccount(
      new Request("http://localhost/api", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      }),
      byId(account.id)
    )

    const stored = await db.emailAccount.findUniqueOrThrow({ where: { id: account.id } })
    expect(stored.refreshToken).toBe(SECRET)
  })

  it("still returns the fields the UI needs", async () => {
    const user = await signIn()
    await seedAccount(user.id, "work@corp.test")

    const body = await (await listAccounts()).json()
    expect(body.accounts[0]).toMatchObject({
      email: "work@corp.test",
      provider: "GMAIL",
      isActive: true,
    })
    expect(body.accounts[0].id).toEqual(expect.any(String))
    expect(body.accounts[0].createdAt).toEqual(expect.any(String))
  })

  it("requires auth", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    expect((await listAccounts()).status).toBe(401)
  })
})

describe("mailbox connections cannot be faked", () => {
  const connect = (provider: string) =>
    createAccount(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, authorizationCode: "any-code" }),
      })
    )

  it("never fabricates a connected mailbox", async () => {
    await signIn()

    const res = await connect("GMAIL")
    expect(res.status).toBe(501)
    expect((await res.json()).error).toMatch(/no oauth integration is implemented/i)

    expect(await db.emailAccount.count()).toBe(0)
  })

  it("rejects an unknown provider before anything else", async () => {
    await signIn()
    const res = await connect("YAHOO")
    expect(res.status).toBe(400)
    expect(await db.emailAccount.count()).toBe(0)
  })

  it("requires auth", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    expect((await connect("OUTLOOK")).status).toBe(401)
    expect(await db.emailAccount.count()).toBe(0)
  })
})

describe("lead export filename safety", () => {
  it("strips quotes, newlines and path characters from scraped names", () => {
    expect(safeFilename('Acme "Quality" Bakery')).toBe("Acme Quality Bakery")
    expect(safeFilename("Line1\r\nX-Injected: yes")).toBe("Line1 X-Injected yes")
    expect(safeFilename("Line1\r\nX-Injected")).toBe("Line1 X-Injected")
    expect(safeFilename("../../etc/passwd")).toBe("etcpasswd")
    expect(safeFilename("C:\\Users\\bob")).toBe("CUsersbob")
    expect(safeFilename("   ")).toBe("export")
    expect(safeFilename("")).toBe("export")
    expect(safeFilename("!!!")).toBe("export")
    expect(safeFilename("x".repeat(200)).length).toBe(80)
  })

  it("does not let a scraped business name break the response header", async () => {
    const user = await signIn()
    const provider = await db.businessProvider.upsert({
      where: { id: "export-provider" },
      update: {},
      create: { id: "export-provider", name: "Export" },
    })
    const business = await db.business.create({
      data: {
        name: 'Evil\r\nX-Injected: 1"; name="pwned.txt',
        providerId: provider.id,
        providerBusinessId: "evil-1",
      },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await exportLead(new Request("http://localhost/api"), byId(lead.id))
    expect(res.status).toBe(200)

    const disposition = res.headers.get("content-disposition")!
    expect(disposition).not.toContain("\r")
    expect(disposition).not.toContain("\n")
    expect(disposition.split('"').length - 1).toBe(2)
    expect(disposition).toMatch(/^attachment; filename="lead-[^"]+\.txt"$/)
  })

  it("falls back to the lead id when the business has no usable name", async () => {
    const user = await signIn()
    const provider = await db.businessProvider.upsert({
      where: { id: "export-provider" },
      update: {},
      create: { id: "export-provider", name: "Export" },
    })
    const business = await db.business.create({
      data: { name: "???", providerId: provider.id, providerBusinessId: "weird-1" },
    })
    const lead = await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    const res = await exportLead(new Request("http://localhost/api"), byId(lead.id))
    const disposition = res.headers.get("content-disposition")!
    expect(disposition).toBe(`attachment; filename="lead-${lead.id}.txt"`)
  })
})
