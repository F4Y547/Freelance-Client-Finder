import {
  healthCheck,
  listJobs,
  getJob,
  hasActiveJob,
  downloadCsv,
  proxiesFromEnv,
  buildJobRequest,
} from "@/lib/scraper/client"

const LIVE = process.env.SCRAPER_BASE_URL || "http://localhost:8080"

// Opt-in: these hit the real Docker container. Run with
// RUN_LIVE_SCRAPER_TESTS=1 (and `npm run scraper:up`) to verify against it.
const describeLive = process.env.RUN_LIVE_SCRAPER_TESTS === "1" ? describe : describe.skip

describeLive("live scraper integration", () => {
  beforeAll(async () => {
    if (!(await healthCheck())) {
      throw new Error(
        `Scraper not reachable at ${LIVE}. Start it with "npm run scraper:up" or set SKIP_LIVE_SCRAPER=1.`
      )
    }
  }, 20_000)

  it("reports the scraper as healthy", async () => {
    expect(await healthCheck()).toBe(true)
  })

  it("parses real job ids and names from the live API", async () => {
    const jobs = await listJobs()
    expect(Array.isArray(jobs)).toBe(true)

    for (const job of jobs) {
      expect(job.id).not.toBe("")
      expect(typeof job.status).toBe("string")
      expect(job.status).not.toBe("unknown")
    }
  })

  it("fetches a real job by the id the list reported", async () => {
    const jobs = await listJobs()
    if (jobs.length === 0) return

    const job = await getJob(jobs[0].id)
    expect(job.id).toBe(jobs[0].id)
    expect(job.status).toEqual(expect.any(String))
  })

  it("does not report a finished job as active", async () => {
    const jobs = await listJobs()
    const finished = jobs.filter((j) => ["ok", "done", "error"].includes(j.status.toLowerCase()))
    if (finished.length === jobs.length) {
      expect(await hasActiveJob()).toBe(false)
    }
  }, 20_000)

  it("downloads a real CSV for a finished job", async () => {
    const jobs = await listJobs()
    const done = jobs.find((j) => j.status.toLowerCase() === "ok")
    if (!done) return

    const csv = await downloadCsv(done.id)
    expect(typeof csv).toBe("string")
    expect(csv.length).toBeGreaterThan(0)
  }, 60_000)
})

describe("job request building", () => {
  it("builds a request the scraper accepts", () => {
    const body = buildJobRequest({
      keywords: ["coffee shop"],
      coords: { lat: "23.8103", lon: "90.4125" },
      depth: 3,
      email: true,
      maxTime: 120,
    })

    expect(body.keywords).toEqual(["coffee shop"])
    expect(body.lat).toBe("23.8103")
    expect(body.lon).toBe("90.4125")
    expect(body.depth).toBe(3)
    expect(body.email).toBe(true)
    expect(body.max_time).toBe(120)
    expect(body.lang).toBe("en")
  })

  it("includes proxies only when configured", () => {
    delete process.env.SCRAPER_PROXIES
    expect(proxiesFromEnv()).toBeUndefined()

    process.env.SCRAPER_PROXIES = "http://a:1, http://b:2 ,"
    expect(proxiesFromEnv()).toEqual(["http://a:1", "http://b:2"])

    const body = buildJobRequest({
      keywords: ["x"],
      coords: { lat: "1", lon: "2" },
      depth: 1,
      email: false,
      maxTime: 60,
    })
    expect(body.proxies).toEqual(["http://a:1", "http://b:2"])
    delete process.env.SCRAPER_PROXIES
  })
})
