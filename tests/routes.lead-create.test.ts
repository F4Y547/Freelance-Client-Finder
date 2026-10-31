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
import { POST as createLead } from "@/app/api/leads/route"
import { POST as generateOutreach } from "@/app/api/outreach/generate/route"

const DETAIL_PAGE = path.join(
  process.cwd(),
  "src",
  "app",
  "(dashboard)",
  "find-clients",
  "[id]",
  "page.tsx"
)

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const post = (url: string, body: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

async function signIn() {
  const user = await createUser(`detail-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedBusiness() {
  const provider = await db.businessProvider.upsert({
    where: { id: "detail-provider" },
    update: {},
    create: { id: "detail-provider", name: "Detail" },
  })
  return db.business.create({
    data: {
      name: "Riverside Dental",
      email: "hello@riverside.test",
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
}

describe("saving a lead from a business page", () => {
  it("returns the created lead so the page can use its id", async () => {
    await signIn()
    const business = await seedBusiness()

    const res = await createLead(post("http://localhost/api", { businessId: business.id }))
    expect(res.status).toBe(201)

    const body = await res.json()
    expect(body.lead.id).toEqual(expect.any(String))
    expect(body.lead.businessId).toBe(business.id)
    expect(body.existing).toBeUndefined()
  })

  it("is idempotent: saving twice returns the same lead", async () => {
    const user = await signIn()
    const business = await seedBusiness()

    const first = await (await createLead(post("http://localhost/api", { businessId: business.id }))).json()
    const second = await createLead(post("http://localhost/api", { businessId: business.id }))

    expect(second.status).toBe(200)
    const body = await second.json()
    expect(body.existing).toBe(true)
    expect(body.lead.id).toBe(first.lead.id)
    expect(await db.lead.count({ where: { userId: user.id } })).toBe(1)
  })

  it("rejects an unknown business", async () => {
    await signIn()
    const res = await createLead(post("http://localhost/api", { businessId: "does-not-exist" }))
    expect(res.status).toBe(404)
  })
})

describe("outreach generation from a business page", () => {
  it("generates a draft for a real lead id", async () => {
    await signIn()
    const business = await seedBusiness()
    const { lead } = await (
      await createLead(post("http://localhost/api", { businessId: business.id }))
    ).json()

    const res = await generateOutreach(
      post("http://localhost/api", { leadId: lead.id, tone: "professional" })
    )
    expect(res.status).toBe(200)
    expect((await res.json()).outreach.subject).toEqual(expect.any(String))
  })

  it("rejects the old hardcoded placeholder id", async () => {
    await signIn()
    const res = await generateOutreach(post("http://localhost/api", { leadId: "temp" }))
    expect(res.status).toBeGreaterThanOrEqual(400)
  })

  it("still refuses another user's lead", async () => {
    const owner = await createUser("gen-owner@test.local")
    await authAs(owner)
    const business = await seedBusiness()
    const { lead } = await (
      await createLead(post("http://localhost/api", { businessId: business.id }))
    ).json()
    expect(lead).toBeDefined()
    await signIn()

    const res = await generateOutreach(post("http://localhost/api", { leadId: lead.id }))
    expect(res.status).toBe(403)
  })
})

describe("business detail page wiring", () => {
  const source = () => fs.readFileSync(DETAIL_PAGE, "utf8")

  it("no longer sends a placeholder lead id", () => {
    expect(source()).not.toContain('leadId: "temp"')
  })

  it("passes a real lead id to the generate endpoint", () => {
    const text = source()
    expect(text).toContain("const [savedLeadId, setSavedLeadId] = useState")
    expect(text).toContain("body: JSON.stringify({ leadId, tone:")
  })

  it("reports failures instead of failing silently", () => {
    const text = source()
    const generate = text.slice(text.indexOf("const handleGenerateOutreach"))
    expect(generate).toContain('addToast({ title: data?.error || "Failed to generate outreach", variant: "error" })')
    expect(generate).toContain("} else {")
  })

  it("saves the lead before generating outreach", () => {
    const text = source()
    const generate = text.slice(text.indexOf("const handleGenerateOutreach"))
    expect(generate).toContain("await ensureLead()")
  })
})
