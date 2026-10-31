jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as importLeads } from "@/app/api/leads/import/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const post = (csvData: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csvData }),
  })

async function signIn() {
  const user = await createUser(`import-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

describe("CSV lead import", () => {
  it("imports rows and creates one lead per business", async () => {
    const user = await signIn()
    const csv = [
      "name,email,phone,website",
      "Acme Corp,hello@acme.test,+1-555-0100,https://acme.test",
      "Beta LLC,hi@beta.test,+1-555-0101,https://beta.test",
    ].join("\n")

    const res = await importLeads(post(csv))
    expect(res.status).toBe(200)
    expect((await res.json()).imported).toBe(2)

    expect(await db.lead.count({ where: { userId: user.id } })).toBe(2)
    const acme = await db.business.findFirstOrThrow({ where: { name: "Acme Corp" } })
    expect(acme.email).toBe("hello@acme.test")
    expect(acme.phone).toBe("+1-555-0100")
  })

  it("does not duplicate leads when the same file is imported twice", async () => {
    const user = await signIn()
    const csv = "name,email,website\nAcme Corp,hello@acme.test,https://acme.test"

    expect((await importLeads(post(csv))).status).toBe(200)
    expect((await importLeads(post(csv))).status).toBe(200)

    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
    expect(await db.business.count()).toBe(1)
  })

  it("does not wipe existing field data when a re-import omits a column", async () => {
    const user = await signIn()

    await importLeads(
      post("name,email,phone,website\nAcme Corp,hello@acme.test,+1-555-0100,https://acme.test")
    )

    const res = await importLeads(post("name,email\nAcme Corp,hello@acme.test"))
    expect(res.status).toBe(200)

    const acme = await db.business.findFirstOrThrow({ where: { name: "Acme Corp" } })
    expect(acme.email).toBe("hello@acme.test")
    expect(acme.phone).toBe("+1-555-0100")
    expect(acme.website).toBe("https://acme.test")
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
  })

  it("keeps a newly supplied value on re-import", async () => {
    await signIn()
    await importLeads(post("name,email,website\nAcme Corp,old@acme.test,https://acme.test"))

    await importLeads(post("name,email,website\nAcme Corp,new@acme.test,https://acme.test"))

    const acme = await db.business.findFirstOrThrow({ where: { name: "Acme Corp" } })
    expect(acme.email).toBe("new@acme.test")
  })

  it("matches categories case-insensitively", async () => {
    const user = await signIn()
    const category = await db.businessCategory.create({
      data: { name: "Coffee Shop", slug: "coffee-shop" },
    })

    const res = await importLeads(
      post("name,email,category\nCafe One,hi@cafe.test,coffee shop")
    )
    expect(res.status).toBe(200)

    const business = await db.business.findFirstOrThrow({ where: { name: "Cafe One" } })
    expect(business.categoryId).toBe(category.id)
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
  })

  it("still imports rows when a category does not exist", async () => {
    const user = await signIn()

    const res = await importLeads(
      post("name,email,category\nCafe Two,hi@cafe2.test,Underwater Basket Weaving")
    )
    expect(res.status).toBe(200)

    const business = await db.business.findFirstOrThrow({ where: { name: "Cafe Two" } })
    expect(business.categoryId).toBeNull()
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
  })

  it("rejects a CSV with no name column", async () => {
    await signIn()
    const res = await importLeads(post("email,website\nhello@acme.test,https://acme.test"))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/name/i)
  })

  it("rejects a CSV with no data rows", async () => {
    await signIn()
    const res = await importLeads(post("name,email,website"))
    expect(res.status).toBe(400)
  })

  it("enforces the row limit", async () => {
    await signIn()
    const rows = ["name,email", ...Array.from({ length: 1001 }, (_, i) => `Biz ${i},b${i}@t.test`)]
    const res = await importLeads(post(rows.join("\n")))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/1000 rows/)
  })

  it("requires authentication", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    const res = await importLeads(post("name,email\nAcme,a@t.test"))
    expect(res.status).toBe(401)
    expect(await db.business.count()).toBe(0)
  })

  it("handles quoted fields containing commas", async () => {
    const user = await signIn()
    const res = await importLeads(
      post('name,email,website\n"Smith, Jones & Co",jones@smith.test,https://smith.test')
    )
    expect(res.status).toBe(200)

    const business = await db.business.findFirstOrThrow()
    expect(business.name).toBe("Smith, Jones & Co")
    expect(business.email).toBe("jones@smith.test")
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
  })
})
