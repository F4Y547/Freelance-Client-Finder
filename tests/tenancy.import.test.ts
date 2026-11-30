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
import { GET as getBusiness } from "@/app/api/businesses/[id]/route"
import { POST as searchBusinesses } from "@/app/api/business-search/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const csvPost = (csvData: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ csvData }),
  })

const searchPost = (location: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ location }),
  })

describe("imported prospects are tenant-scoped", () => {
  it("keeps another user's import out of detail, search and re-import", async () => {
    const alice = await authAs(await createUser("alice-import@test.local"))
    expect(
      (await importLeads(csvPost("name,email,website\nPrivate Cafe,secret@cafe.test,https://cafe.test"))).status
    ).toBe(200)
    const owned = await db.business.findFirstOrThrow({ where: { name: "Private Cafe" } })
    expect(owned.ownerId).toBe(alice.id)

    const bob = await authAs(await createUser("bob-import@test.local"))
    const detail = await getBusiness(new Request("http://localhost/api"), {
      params: Promise.resolve({ id: owned.id }),
    })
    expect(detail.status).toBe(404)

    const search = await searchBusinesses(searchPost("23.8, 90.4"))
    expect(search.status).toBe(200)
    expect((await search.json()).businesses).toHaveLength(0)

    // A second account importing the same contact gets its own row, and its
    // values never overwrite Alice's lead data.
    expect(
      (
        await importLeads(
          csvPost("name,email,website\nBob's Cafe,secret@cafe.test,https://bob.test")
        )
      ).status
    ).toBe(200)
    expect(await db.business.count()).toBe(2)
    const aliceRow = await db.business.findFirstOrThrow({ where: { ownerId: alice.id } })
    expect(aliceRow.name).toBe("Private Cafe")
    expect(aliceRow.email).toBe("secret@cafe.test")
    const bobRow = await db.business.findFirstOrThrow({ where: { ownerId: bob.id } })
    expect(bobRow.name).toBe("Bob's Cafe")
    expect(bobRow.website).toBe("https://bob.test")
  })
})
