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
import { ingestScrapedRows } from "@/lib/scraper/ingest"
import { GET as getScrapeJob, DELETE as deleteScrapeJob } from "@/app/api/scrape/[id]/route"
import { POST as ingestScrapeJob } from "@/app/api/scrape/[id]/ingest/route"

afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })
const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

describe("one tenant's scrape cannot erase another tenant's contact details", () => {
  // Ingest keys on the provider's own id, so the seed must use the same one
  // the ingest path would derive (here, place_id = "acme-1").
  async function seedBusinessWithContact() {
    const provider = await db.businessProvider.upsert({
      where: { id: "gmaps-scraper" },
      update: {},
      create: { id: "gmaps-scraper", name: "Google Maps Scraper", type: "GOOGLE_MAPS_SCRAPER" },
    })
    const business = await db.business.create({
      data: {
        providerId: provider.id,
        providerBusinessId: "acme-1",
        name: "Acme Dental",
        email: "info@acme.test",
        phone: "+1-555-0100",
        website: "https://acme.test",
        address: "1 Main St",
      },
    })
    return { provider, business }
  }

  it("keeps the existing email when a later CSV has an empty cell", async () => {
    const { business } = await seedBusinessWithContact()

    await ingestScrapedRows([
      {
        title: "Acme Dental",
        place_id: "acme-1",
        emails: "",
        phone: "",
        website: "",
        category: "",
        address: "",
        review_rating: "",
        review_count: "",
        latitude: "",
        longitude: "",
        link: "",
        cid: "",
      } as never,
    ])

    const after = await db.business.findUniqueOrThrow({ where: { id: business.id } })
    expect(after.email).toBe("info@acme.test")
    expect(after.phone).toBe("+1-555-0100")
    expect(after.website).toBe("https://acme.test")
    expect(after.address).toBe("1 Main St")
  })

  it("still applies a new value when the CSV does carry one", async () => {
    const { business } = await seedBusinessWithContact()

    await ingestScrapedRows([
      {
        title: "Acme Dental",
        place_id: "acme-1",
        emails: "new@acme.test",
        phone: "+1-555-9999",
        website: "",
        category: "",
        address: "",
        review_rating: "",
        review_count: "",
        latitude: "",
        longitude: "",
        link: "",
        cid: "",
      } as never,
    ])

    const after = await db.business.findUniqueOrThrow({ where: { id: business.id } })
    expect(after.email).toBe("new@acme.test")
    expect(after.phone).toBe("+1-555-9999")
    // An absent cell still leaves the old value alone.
    expect(after.website).toBe("https://acme.test")
  })

  it("does not null out a contact detail another user is relying on", async () => {
    const user = await createUser("shared-biz@test.local")
    await authAs(user)
    const { business } = await seedBusinessWithContact()
    await db.lead.create({ data: { userId: user.id, businessId: business.id } })

    await ingestScrapedRows([
      {
        title: "Acme Dental",
        place_id: "acme-1",
        emails: "",
        phone: "",
        website: "",
        category: "",
        address: "",
        review_rating: "",
        review_count: "",
        latitude: "",
        longitude: "",
        link: "",
        cid: "",
      } as never,
    ])

    const leadView = await db.lead.findFirstOrThrow({
      where: { userId: user.id },
      include: { business: true },
    })
    expect(leadView.business.email).toBe("info@acme.test")
  })
})

describe("scrape jobs are owned by the user who started them", () => {
  async function seedJob(userId: string, jobId: string) {
    return db.scrapeJob.create({ data: { id: jobId, userId, status: "RUNNING" } })
  }

  it("refuses to read another user's job", async () => {
    const owner = await createUser("scrape-owner@test.local")
    await seedJob(owner.id, "job-a")

    await createUser("scrape-intruder@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "scrape-intruder@test.local" } }))

    const res = await getScrapeJob(new Request("http://localhost/api"), byId("job-a"))
    expect(res.status).toBe(404)
  })

  it("refuses to delete another user's job", async () => {
    const owner = await createUser("scrape-owner2@test.local")
    await seedJob(owner.id, "job-b")

    await createUser("scrape-intruder2@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "scrape-intruder2@test.local" } }))

    const res = await deleteScrapeJob(new Request("http://localhost/api"), byId("job-b"))
    expect(res.status).toBe(404)
  })

  it("refuses to ingest another user's job", async () => {
    const owner = await createUser("scrape-owner3@test.local")
    await seedJob(owner.id, "job-c")

    await createUser("scrape-intruder3@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "scrape-intruder3@test.local" } }))

    const res = await ingestScrapeJob(post({}), byId("job-c"))
    expect(res.status).toBe(404)
  })

  it("rejects an unknown job id rather than trusting the scraper", async () => {
    await createUser("scrape-solo@test.local")
    await authAs(await db.user.findUniqueOrThrow({ where: { email: "scrape-solo@test.local" } }))

    const res = await getScrapeJob(new Request("http://localhost/api"), byId("never-existed"))
    expect(res.status).toBe(404)
  })
})

describe("ingest is bounded and non-destructive by default", () => {
  it("defaults cleanup to false so the job survives an ingest", () => {
    const text = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "api", "scrape", "[id]", "ingest", "route.ts"),
      "utf8"
    )
    expect(text).toMatch(/cleanup: z\.boolean\(\)\.default\(false\)/)
  })

  it("caps rows per ingest", () => {
    const text = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "api", "scrape", "[id]", "ingest", "route.ts"),
      "utf8"
    )
    expect(text).toContain("MAX_ROWS_PER_INGEST")
    expect(text).toContain("413")
  })

  it("the shared business upsert never writes a null contact field", () => {
    const text = fs.readFileSync(path.join(process.cwd(), "src", "lib", "scraper", "ingest.ts"), "utf8")
    // Slice the business upsert's update branch specifically.
    const start = text.indexOf("db.business.upsert({")
    const branch = text.slice(start, text.indexOf("create: {", start))
    expect(branch).toMatch(/\.\.\.\(scrapedEmail \? \{ email: scrapedEmail \}/)
    expect(branch).toMatch(/\.\.\.\(row\.phone \? \{ phone: row\.phone \}/)
    expect(branch).toMatch(/\.\.\.\(row\.website \? \{ website: row\.website \}/)
    // The old code wrote `row.phone || null`, which erased a known contact.
    expect(branch).not.toMatch(/phone: row\.phone \|\| null/)
    expect(branch).not.toMatch(/email: firstEmail\(row\.emails\)/)
  })
})
