jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

const mockHealthCheck = jest.fn()
const mockHasActiveJob = jest.fn()
const mockCreateJob = jest.fn()
const mockGetJob = jest.fn()
const mockDeleteJob = jest.fn()
const mockDownloadCsv = jest.fn()
const mockIngest = jest.fn()
const mockResolveCoords = jest.fn()

jest.mock("@/lib/scraper/client", () => ({
  healthCheck: (...args: unknown[]) => mockHealthCheck(...args),
  hasActiveJob: (...args: unknown[]) => mockHasActiveJob(...args),
  createJob: (...args: unknown[]) => mockCreateJob(...args),
  getJob: (...args: unknown[]) => mockGetJob(...args),
  deleteJob: (...args: unknown[]) => mockDeleteJob(...args),
  downloadCsv: (...args: unknown[]) => mockDownloadCsv(...args),
  listJobs: jest.fn(),
  proxiesFromEnv: jest.fn(),
  buildJobRequest: jest.fn((input: Record<string, unknown>) => input),
  ScraperUnavailableError: class ScraperUnavailableError extends Error {},
}))

jest.mock("@/lib/scraper/ingest", () => ({
  ingestScrapedRows: (...args: unknown[]) => mockIngest(...args),
  SCRAPER_PROVIDER_ID: "gmaps-scraper",
}))

jest.mock("@/lib/scraper/geocode", () => ({
  resolveCoords: (...args: unknown[]) => mockResolveCoords(...args),
  parseCoordPair: jest.fn(),
  geocodePlace: jest.fn(),
}))

import { authAs, createUser, resetDb } from "./helpers/db"
import { db } from "@/lib/db"
import { POST as createScrape } from "@/app/api/scrape/route"
import {
  GET as getScrape,
  DELETE as deleteScrape,
} from "@/app/api/scrape/[id]/route"
import { POST as ingestScrape } from "@/app/api/scrape/[id]/ingest/route"

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const CSV = [
  "title,place,address,city,phone,website,emails,rating,reviews,category,latitude,longitude,link",
  '"Cafe One","https://maps.example/1","12 Main St","Austin","+1-555-0100","https://cafe.test","hi@cafe.test","4.5","120","Cafe","30.2672","-97.7431","https://maps.example/1"',
].join("\n")

beforeEach(async () => {
  await resetDb()
  mockHealthCheck.mockReset().mockResolvedValue(true)
  mockHasActiveJob.mockReset().mockResolvedValue(false)
  mockCreateJob.mockReset().mockResolvedValue({ id: "job-1" })
  mockGetJob.mockReset().mockResolvedValue({ id: "job-1", status: "ok" })
  mockDeleteJob.mockReset().mockResolvedValue(undefined)
  mockDownloadCsv.mockReset().mockResolvedValue(CSV)
  mockIngest.mockReset().mockResolvedValue({ created: 2, updated: 0, skipped: 0, total: 2 })
  mockResolveCoords.mockReset().mockResolvedValue({ lat: "30.2672", lon: "-97.7431" })
})

let currentUserId = ""

async function signIn() {
  const user = await createUser("scraper@test.local")
  await authAs(user)
  currentUserId = user.id
  return user
}

/**
 * Scrape jobs live in a shared external queue, so the API now requires a
 * ScrapeJob row proving this user owns the id before polling or ingesting it.
 */
async function ownJob(jobId: string) {
  await db.scrapeJob.create({
    data: { id: jobId, userId: currentUserId, status: "RUNNING" },
  })
}

describe("creating a scrape job", () => {
  it("requires authentication", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    const res = await createScrape(post({ keywords: ["coffee"], location: "Austin, TX" }))
    expect(res.status).toBe(401)
    expect(mockCreateJob).not.toHaveBeenCalled()
  })

  it("returns a helpful 503 when the scraper is down", async () => {
    await signIn()
    mockHealthCheck.mockResolvedValue(false)

    const res = await createScrape(post({ keywords: ["coffee"], location: "Austin, TX" }))
    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain("npm run scraper:up")
    expect(mockCreateJob).not.toHaveBeenCalled()
  })

  it("refuses to start a second concurrent job", async () => {
    await signIn()
    mockHasActiveJob.mockResolvedValue(true)

    const res = await createScrape(post({ keywords: ["coffee"], location: "Austin, TX" }))
    expect(res.status).toBe(409)
    expect(mockCreateJob).not.toHaveBeenCalled()
  })

  it("creates the job and returns the resolved coordinates", async () => {
    await signIn()

    const res = await createScrape(post({ keywords: ["coffee shops"], location: "30.2672, -97.7431", depth: 1 }))
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.jobId).toBe("job-1")
    expect(body.coords).toEqual({ lat: "30.2672", lon: "-97.7431" })
    expect(mockCreateJob).toHaveBeenCalledTimes(1)
  })

  it("warns on large jobs", async () => {
    await signIn()
    const keywords = Array.from({ length: 10 }, (_, i) => `kw ${i}`)

    const res = await createScrape(post({ keywords, location: "Austin, TX" }))
    expect((await res.json()).warning).toMatch(/rate-limit/i)
  })

  it("enforces the keyword and depth caps", async () => {
    await signIn()

    const tooManyKeywords = await createScrape(
      post({ keywords: Array.from({ length: 21 }, (_, i) => `k${i}`), location: "Austin, TX" })
    )
    expect(tooManyKeywords.status).toBe(400)

    const tooDeep = await createScrape(
      post({ keywords: ["coffee"], location: "Austin, TX", depth: 50 })
    )
    expect(tooDeep.status).toBe(400)
  })

  it("rejects a location it cannot resolve", async () => {
    await signIn()
    mockResolveCoords.mockResolvedValue(null)

    const res = await createScrape(post({ keywords: ["coffee"], location: "nowhere at all" }))
    expect(res.status).toBe(400)
    expect(mockCreateJob).not.toHaveBeenCalled()
  })
})

describe("scraping job status and cleanup", () => {
  it("proxies the job status", async () => {
    await signIn()
    await ownJob("job-1")
    mockGetJob.mockResolvedValue({ id: "job-1", status: "working" })

    const res = await getScrape(
      new Request("http://localhost/api/scrape/job-1"),
      byId("job-1")
    )
    expect(res.status).toBe(200)
    expect((await res.json()).status).toBe("working")
  })

  it("refuses to read another user's job", async () => {
    await signIn()
    const other = await createUser("scraper-other2@test.local")
    await db.scrapeJob.create({ data: { id: "job-y", userId: other.id, status: "RUNNING" } })

    const res = await getScrape(
      new Request("http://localhost/api/scrape/job-y"),
      byId("job-y")
    )
    expect(res.status).toBe(404)
  })

  it("deletes the job on request", async () => {
    await signIn()
    await ownJob("job-1")
    const res = await deleteScrape(
      new Request("http://localhost/api/scrape/job-1", { method: "DELETE" }),
      byId("job-1")
    )
    expect(res.status).toBe(200)
    expect(mockDeleteJob).toHaveBeenCalledWith("job-1")
  })

  it("refuses to delete another user's job", async () => {
    await signIn()
    const other = await createUser("scraper-other3@test.local")
    await db.scrapeJob.create({ data: { id: "job-z", userId: other.id, status: "RUNNING" } })

    const res = await deleteScrape(
      new Request("http://localhost/api/scrape/job-z", { method: "DELETE" }),
      byId("job-z")
    )
    expect(res.status).toBe(404)
    expect(mockDeleteJob).not.toHaveBeenCalled()
  })

  it("requires auth for status and delete", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")

    expect(
      (await getScrape(new Request("http://localhost/api/scrape/job-1"), byId("job-1"))).status
    ).toBe(401)
    expect(
      (
        await deleteScrape(
          new Request("http://localhost/api/scrape/job-1", { method: "DELETE" }),
          byId("job-1")
        )
      ).status
    ).toBe(401)
  })
})

describe("ingesting scrape results", () => {
  it("refuses to ingest a job that is not finished", async () => {
    await signIn()
    await ownJob("job-1")
    mockGetJob.mockResolvedValue({ id: "job-1", status: "working" })

    const res = await ingestScrape(post({}), byId("job-1"))
    expect(res.status).toBe(409)
    expect(mockIngest).not.toHaveBeenCalled()
  })

  it("parses the CSV, ingests it and cleans the job up", async () => {
    await signIn()
    await ownJob("job-1")

    const res = await ingestScrape(post({ cleanup: true }), byId("job-1"))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ created: 2, updated: 0, skipped: 0, total: 2 })

    expect(mockDownloadCsv).toHaveBeenCalledWith("job-1", expect.any(Number))
    const rows = mockIngest.mock.calls[0][0] as { title: string; website: string }[]
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toBe("Cafe One")
    expect(rows[0].website).toBe("https://cafe.test")
    expect(mockDeleteJob).toHaveBeenCalledWith("job-1")
  })

  it("keeps the job when cleanup is disabled", async () => {
    await signIn()
    await ownJob("job-1")

    const res = await ingestScrape(post({ cleanup: false }), byId("job-1"))
    expect(res.status).toBe(200)
    expect(mockDeleteJob).not.toHaveBeenCalled()
  })

  it("keeps the job by default so the import can be repeated", async () => {
    await signIn()
    await ownJob("job-1")
    const res = await ingestScrape(post({}), byId("job-1"))
    expect(res.status).toBe(200)
    expect(mockDeleteJob).not.toHaveBeenCalled()
  })

  it("still returns results if the cleanup delete fails", async () => {
    await signIn()
    await ownJob("job-1")
    mockDeleteJob.mockRejectedValue(new Error("scraper busy"))

    const res = await ingestScrape(post({ cleanup: true }), byId("job-1"))
    expect(res.status).toBe(200)
    expect((await res.json()).total).toBe(2)
  })

  it("refuses a job owned by another user", async () => {
    await signIn()
    const other = await createUser("scraper-other@test.local")
    await db.scrapeJob.create({ data: { id: "job-x", userId: other.id, status: "RUNNING" } })

    const res = await ingestScrape(post({}), byId("job-x"))
    expect(res.status).toBe(404)
    expect(mockIngest).not.toHaveBeenCalled()
  })

  it("requires auth", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    const res = await ingestScrape(post({}), byId("job-1"))
    expect(res.status).toBe(401)
    expect(mockIngest).not.toHaveBeenCalled()
  })
})
