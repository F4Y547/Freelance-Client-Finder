jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as discover } from "@/app/api/discovery/overpass/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.restoreAllMocks()
})

const req = (body: unknown) =>
  new Request("http://localhost/api/discovery/overpass", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

describe("OpenStreetMap discovery source", () => {
  it("ingests real Overpass elements without inventing data", async () => {
    await authAs(await createUser("overpass@test.local"))
    jest.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes("nominatim")) {
        return new Response(JSON.stringify([{ lat: "23.8", lon: "90.4" }]), { status: 200 })
      }
      return new Response(
        JSON.stringify({
          elements: [
            {
              type: "node",
              id: 4242,
              lat: 23.81,
              lon: 90.41,
              tags: { name: "Corner Cafe", amenity: "cafe", phone: "+8801000" },
            },
            { type: "node", id: 4243, lat: 50, lon: 50, tags: { name: "Far Away" } },
          ],
        }),
        { status: 200 }
      )
    })

    const res = await discover(req({ location: "Dhaka", radiusKm: 10, categories: ["Cafe"] }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.created).toBe(1)
    expect(body.skipped).toBe(1)

    const business = await db.business.findFirstOrThrow({ where: { name: "Corner Cafe" } })
    expect(business.providerId).toBe("overpass")
    expect(business.providerBusinessId).toBe("node-4242")
    expect(business.phone).toBe("+8801000")
    expect(business.sourceUrl).toContain("openstreetmap.org/node/4242")
  })

  it("reports provider failures honestly", async () => {
    await authAs(await createUser("overpass-fail@test.local"))
    jest.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes("nominatim")) {
        return new Response(JSON.stringify([{ lat: "23.8", lon: "90.4" }]), { status: 200 })
      }
      return new Response("bad gateway", { status: 502 })
    })
    const res = await discover(req({ location: "Dhaka", radiusKm: 10 }))
    expect(res.status).toBe(502)
    expect((await res.json()).error).toMatch(/Overpass returned 502/)
  })
})
