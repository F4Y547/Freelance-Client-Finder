jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("@/lib/scraper/geocode", () => ({
  resolveCoords: jest.fn(),
}))

import { db } from "@/lib/db"
import { resolveCoords } from "@/lib/scraper/geocode"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as searchBusinesses } from "@/app/api/business-search/route"
import { GET as getAnalytics } from "@/app/api/analytics/route"

const mockedResolveCoords = resolveCoords as jest.Mock

const knownPlaces: Record<string, { lat: string; lon: string }> = {
  dhaka: { lat: "23.81", lon: "90.41" },
  austin: { lat: "30.2672", lon: "-97.7431" },
}

function stubGeocoder() {
  mockedResolveCoords.mockImplementation(async (location: string) => {
    const pair = location.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    if (pair) return { lat: pair[1], lon: pair[2] }
    const key = Object.keys(knownPlaces).find((k) => location.toLowerCase().includes(k))
    return key ? knownPlaces[key] : null
  })
}

const post = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  stubGeocoder()
})

async function seedBusiness(name: string, lat: number | null, lon: number | null, city: string | null) {
  const provider = await db.businessProvider.upsert({
    where: { id: "geo-provider" },
    update: {},
    create: { id: "geo-provider", name: "Geo" },
  })
  return db.business.create({
    data: {
      name,
      city,
      latitude: lat,
      longitude: lon,
      providerId: provider.id,
      providerBusinessId: `${name}-${lat}-${lon}`,
    },
  })
}

describe("business search geo filtering", () => {
  beforeEach(async () => {
    await seedBusiness("Dhake Diner", 23.81, 90.41, "Dhaka")
    await seedBusiness("Dhake Cafe", 23.82, 90.42, "Dhaka")
    await seedBusiness("Austin BBQ", 30.2672, -97.7431, "Austin")
    await seedBusiness("Far Away Cafe", 40.7128, -74.006, "New York")
    await seedBusiness("No Coords Cafe", null, null, "Dhaka")
    await seedBusiness("No Coords Gym", null, null, "Austin")
  })

  it("returns only businesses within the radius of explicit coordinates", async () => {
    const user = await createUser("geo@test.local")
    await authAs(user)

    const res = await searchBusinesses(
      post("/api/business-search", { location: "30.2672, -97.7431", radius: 25, pageSize: 50 })
    )
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.locationResolved).toBe(true)
    const names = body.businesses.map((b: { name: string }) => b.name)
    expect(names).toContain("Austin BBQ")
    expect(names).not.toContain("Dhake Diner")
    expect(names).not.toContain("Far Away Cafe")
    expect(names).not.toContain("No Coords Gym")
  })

  it("narrows results as the radius shrinks", async () => {
    const user = await createUser("radius@test.local")
    await authAs(user)

    const wide = await (
      await searchBusinesses(post("/api/business-search", { location: "Dhaka", radius: 25, pageSize: 50 }))
    ).json()
    const tight = await (
      await searchBusinesses(post("/api/business-search", { location: "Dhaka", radius: 1, pageSize: 50 }))
    ).json()

    expect(wide.total).toBeGreaterThan(tight.total)
    expect(tight.businesses.every((b: { distanceKm: number }) => b.distanceKm <= 1)).toBe(true)
  })

  it("keeps coordinate-less businesses only when the city matches the query", async () => {
    const user = await createUser("city@test.local")
    await authAs(user)

    const dhaka = await (
      await searchBusinesses(post("/api/business-search", { location: "Dhaka, Bangladesh", radius: 25, pageSize: 50 }))
    ).json()
    const austin = await (
      await searchBusinesses(post("/api/business-search", { location: "Austin, TX", radius: 25, pageSize: 50 }))
    ).json()

    const dhakaNames = dhaka.businesses.map((b: { name: string }) => b.name)
    const austinNames = austin.businesses.map((b: { name: string }) => b.name)

    expect(dhakaNames).toContain("No Coords Cafe")
    expect(dhakaNames).not.toContain("No Coords Gym")
    expect(austinNames).toContain("No Coords Gym")
    expect(austinNames).not.toContain("No Coords Cafe")
  })

  it("sorts by distance when asked", async () => {
    const user = await createUser("sort@test.local")
    await authAs(user)

    const body = await (
      await searchBusinesses(
        post("/api/business-search", { location: "23.81, 90.41", radius: 25, sortBy: "distance", pageSize: 50 })
      )
    ).json()

    const distances = body.businesses
      .filter((b: { distanceKm: number | null }) => b.distanceKm !== null)
      .map((b: { distanceKm: number }) => b.distanceKm)

    expect(distances).toEqual([...distances].sort((a, b) => a - b))
  })

  it("reports the real filtered total, not a global count", async () => {
    const user = await createUser("total@test.local")
    await authAs(user)

    const body = await (
      await searchBusinesses(post("/api/business-search", { location: "30.2672, -97.7431", radius: 25, pageSize: 1 }))
    ).json()

    expect(body.businesses).toHaveLength(1)
    expect(body.total).toBe(1)
  })

  it("requires a profile", async () => {
    const user = await createUser("noprofile@test.local")
    await authAs(user)
    await db.freelancerProfile.deleteMany({ where: { userId: user.id } })

    const res = await searchBusinesses(post("/api/business-search", { location: "23.81, 90.41", radius: 10 }))
    expect(res.status).toBe(404)
  })
})

describe("analytics aggregates", () => {
  async function seedLead(userId: string, status: string, revenue: number | null) {
    const provider = await db.businessProvider.upsert({
      where: { id: "an-provider" },
      update: {},
      create: { id: "an-provider", name: "Analytics" },
    })
    const business = await db.business.create({
      data: { name: `B-${status}-${Math.random()}`, providerId: provider.id, providerBusinessId: `b-${Math.random()}` },
    })
    return db.lead.create({ data: { userId, businessId: business.id, status, revenue } })
  }

  it("returns the fields the analytics page renders", async () => {
    const user = await createUser("analytics@test.local")
    await authAs(user)

    await seedLead(user.id, "DRAFT", null)
    await seedLead(user.id, "CONTACTED", null)
    await seedLead(user.id, "WON", 2500)

    const res = await getAnalytics()
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.leadsFound).toBe(3)
    expect(body.leadsContacted).toBe(2)
    expect(body.totalRevenue).toBe(2500)
    expect(body.leadsByStatus).toEqual({ DRAFT: 1, CONTACTED: 1, WON: 1 })
    expect(body.conversionRate).toBe(33)
    expect(typeof body.outreachByStatus).toBe("object")
    expect(body.monthlyLeads).toHaveLength(6)
    expect(body.monthlyRevenue).toHaveLength(6)
    expect(Array.isArray(body.topServices)).toBe(true)
    expect(Array.isArray(body.topLeads)).toBe(true)
    expect(body.topLeads.every((l: { id: unknown }) => typeof l.id === "string")).toBe(true)
  })

  it("scopes aggregates to the caller", async () => {
    const mine = await createUser("mine-an@test.local")
    const theirs = await createUser("theirs-an@test.local")
    await seedLead(mine.id, "DRAFT", null)
    await seedLead(theirs.id, "WON", 999)

    await authAs(mine)
    const body = await (await getAnalytics()).json()

    expect(body.leadsFound).toBe(1)
    expect(body.totalRevenue).toBe(0)
  })
})
