jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

const mockResolveCoords = jest.fn()
jest.mock("@/lib/scraper/geocode", () => ({
  resolveCoords: (...args: unknown[]) => mockResolveCoords(...args),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as discover } from "@/app/api/campaigns/[id]/discover/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  mockResolveCoords.mockReset().mockResolvedValue({ lat: "23.8103", lon: "90.4125" })
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })
const post = () => new Request("http://localhost/api", { method: "POST" })

async function seedBusiness(name: string, lat: number | null, lon: number | null) {
  const provider = await db.businessProvider.upsert({
    where: { id: "discover-provider" },
    update: {},
    create: { id: "discover-provider", name: "Discover" },
  })
  return db.business.create({
    data: {
      name,
      city: "Dhaka",
      latitude: lat,
      longitude: lon,
      providerId: provider.id,
      providerBusinessId: name,
    },
  })
}

async function setup(location: string | null, radius = 10) {
  const user = await createUser(`discover-${Math.random()}@test.local`)
  await authAs(user)
  const campaign = await db.campaign.create({
    data: {
      userId: user.id,
      name: "DHaka push",
      location,
      radius,
      status: "ACTIVE",
      opportunityThreshold: 0,
    },
  })
  return { user, campaign }
}

describe("campaign discovery", () => {
  it("only creates leads for businesses inside the radius", async () => {
    const { user, campaign } = await setup("Dhaka")

    await seedBusiness("Very Close", 23.811, 90.413)
    await seedBusiness("Far Away", 24.5, 91.5)
    await seedBusiness("No Coords", null, null)

    const res = await discover(post(), byId(campaign.id))
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.created).toBe(1)
    expect(body.total).toBe(1)

    const leads = await db.lead.findMany({ where: { userId: user.id }, include: { business: true } })
    expect(leads).toHaveLength(1)
    expect(leads[0].business.name).toBe("Very Close")
  })

  it("creates nothing when the location cannot be resolved", async () => {
    const { user, campaign } = await setup("Nowhere At All")
    mockResolveCoords.mockResolvedValue(null)

    await seedBusiness("Far Away", 24.5, 91.5)
    await seedBusiness("Also Far", 25.0, 92.0)

    const res = await discover(post(), byId(campaign.id))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/could not resolve/i)

    expect(await db.lead.count({ where: { userId: user.id } })).toBe(0)
    expect(await db.opportunity.count()).toBe(0)
  })

  it("never runs discovery for another user's campaign", async () => {
    const { campaign } = await setup("Dhaka")
    await seedBusiness("Close", 23.811, 90.413)

    const intruder = await createUser("intruder@test.local")
    await authAs(intruder)

    const res = await discover(post(), byId(campaign.id))
    expect(res.status).toBe(404)
    expect(await db.lead.count()).toBe(0)
  })

  it("is idempotent across repeated runs", async () => {
    const { user, campaign } = await setup("Dhaka")
    await seedBusiness("Close", 23.811, 90.413)

    const first = await discover(post(), byId(campaign.id))
    expect((await first.json()).created).toBe(1)

    const second = await discover(post(), byId(campaign.id))
    expect((await second.json()).created).toBe(0)

    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
    expect(await db.opportunity.count()).toBe(1)
  })

  it("skips businesses below the opportunity threshold", async () => {
    const user = await createUser("threshold@test.local")
    await authAs(user)

    const campaign = await db.campaign.create({
      data: {
        userId: user.id,
        name: "Picky",
        location: "Dhaka",
        radius: 50,
        status: "ACTIVE",
        opportunityThreshold: 100,
      },
    })
    await seedBusiness("Close", 23.811, 90.413)

    const res = await discover(post(), byId(campaign.id))
    expect((await res.json()).created).toBe(0)
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(0)
  })

  it("requires a profile", async () => {
    const user = await createUser("noprofile@test.local")
    await authAs(user)
    await db.freelancerProfile.deleteMany({ where: { userId: user.id } })
    const campaign = await db.campaign.create({
      data: { userId: user.id, name: "No profile", location: "Dhaka", radius: 10, status: "ACTIVE" },
    })

    const res = await discover(post(), byId(campaign.id))
    expect(res.status).toBe(404)
    expect((await res.json()).error).toMatch(/profile/i)
  })

  it("requires auth", async () => {
    const { campaign } = await setup("Dhaka")
    const { setToken } = require("./helpers/db")
    setToken("")

    expect((await discover(post(), byId(campaign.id))).status).toBe(401)
  })
})
