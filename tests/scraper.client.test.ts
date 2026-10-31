export {}

const originalFetch = global.fetch

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

const fetchMock = () => global.fetch as unknown as jest.Mock

beforeEach(() => {
  global.fetch = jest.fn() as unknown as typeof fetch
})

afterAll(() => {
  global.fetch = originalFetch
})

const LIVE_JOB_LIST = [
  {
    ID: "256cf851-6963-4cfe-bbce-16173678bf2d",
    Name: "freelance-client-finder",
    Date: "2026-09-23T21:16:30Z",
    Status: "ok",
    Data: { keywords: ["businesses in Dhaka"], lat: "23.7643863", lon: "90.3890144" },
  },
]

describe("scraper client handles the real API casing", () => {
  it("reads the uppercase ID and Name the scraper actually returns", async () => {
    const { listJobs, getJob } = require("@/lib/scraper/client")
    fetchMock().mockResolvedValue(jsonResponse(LIVE_JOB_LIST))

    const jobs = await listJobs()
    expect(jobs[0].id).toBe("256cf851-6963-4cfe-bbce-16173678bf2d")
    expect(jobs[0].name).toBe("freelance-client-finder")
    expect(jobs[0].status).toBe("ok")

    fetchMock().mockResolvedValue(jsonResponse(LIVE_JOB_LIST[0]))
    const job = await getJob("256cf851-6963-4cfe-bbce-16173678bf2d")
    expect(job.name).toBe("freelance-client-finder")
  })

  it("still reads lowercase fields if the API changes", async () => {
    const { listJobs } = require("@/lib/scraper/client")
    fetchMock().mockResolvedValue(jsonResponse([{ id: "abc", name: "lower", status: "done" }]))

    const jobs = await listJobs()
    expect(jobs[0].id).toBe("abc")
    expect(jobs[0].name).toBe("lower")
    expect(jobs[0].status).toBe("done")
  })

  it("accepts an uppercase id from job creation", async () => {
    const { createJob } = require("@/lib/scraper/client")
    fetchMock().mockResolvedValue(jsonResponse({ ID: "created-123" }, 201))

    const job = await createJob({ name: "x" })
    expect(job.id).toBe("created-123")
  })

  it("still accepts a lowercase id from job creation", async () => {
    const { createJob } = require("@/lib/scraper/client")
    fetchMock().mockResolvedValue(jsonResponse({ id: "created-456" }, 201))

    const job = await createJob({ name: "x" })
    expect(job.id).toBe("created-456")
  })

  it("fails clearly when no id comes back at all", async () => {
    const { createJob } = require("@/lib/scraper/client")
    fetchMock().mockResolvedValue(jsonResponse({ nothing: true }, 201))

    await expect(createJob({ name: "x" })).rejects.toThrow(/did not return a job id/i)
  })
})

describe("one job at a time", () => {
  const { hasActiveJob } = require("@/lib/scraper/client")

  it.each(["working", "pending", "queued", "running", "in_progress", "started", "WEIRD_NEW_STATUS"])(
    "treats %s as an active job",
    async (status) => {
      fetchMock().mockResolvedValue(jsonResponse([{ ID: "a", Status: status }]))
      expect(await hasActiveJob()).toBe(true)
    }
  )

  it.each(["ok", "done", "error", "failed", "cancelled"])(
    "treats %s as finished",
    async (status) => {
      fetchMock().mockResolvedValue(jsonResponse([{ ID: "a", Status: status }]))
      expect(await hasActiveJob()).toBe(false)
    }
  )

  it("matches terminal statuses case-insensitively", async () => {
    fetchMock().mockResolvedValue(jsonResponse([{ ID: "a", Status: "OK" }]))
    expect(await hasActiveJob()).toBe(false)
  })

  it("blocks a new job when one is still running", async () => {
    fetchMock().mockResolvedValue(jsonResponse([{ ID: "a", Status: "working" }]))
    expect(await hasActiveJob()).toBe(true)
  })

  it("allows a new job when the previous one finished", async () => {
    fetchMock().mockResolvedValue(jsonResponse(LIVE_JOB_LIST))
    expect(await hasActiveJob()).toBe(false)
  })

  it("returns false rather than throwing when the scraper is down", async () => {
    fetchMock().mockRejectedValue(new Error("ECONNREFUSED"))
    expect(await hasActiveJob()).toBe(false)
  })
})
