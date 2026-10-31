import {
  CsvTooLargeError,
  GeoCoords,
  ScrapeJobRequest,
  ScrapeJobSummary,
  ScraperUnavailableError,
  isFinishedStatus,
} from "./types"

const BASE = () => process.env.SCRAPER_BASE_URL || "http://localhost:8080"
const UA = "freelance-client-finder/0.1 (local google-maps-scraper client)"

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": UA,
  }
  const key = process.env.SCRAPER_API_KEY
  if (key) h["X-API-Key"] = key
  return h
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 15000
): Promise<Response> {
  try {
    return await fetch(`${BASE()}${path}`, {
      method,
      headers: headers(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    })
  } catch {
    throw new ScraperUnavailableError(
      `Google Maps scraper is not reachable at ${BASE()} — run "npm run scraper:up" first`
    )
  }
}

export async function healthCheck(): Promise<boolean> {
  try {
    const res = await request("GET", "/api/v1/jobs", undefined, 5000)
    return res.ok
  } catch {
    return false
  }
}

export async function createJob(
  body: ScrapeJobRequest
): Promise<{ id: string }> {
  const res = await request("POST", "/api/v1/jobs", body, 30000)
  if (res.status === 422) {
    const detail = await res.text().catch(() => "")
    throw new Error(`Scraper rejected job (422): ${detail.slice(0, 300)}`)
  }
  if (!res.ok) {
    throw new Error(`Scraper create job failed: HTTP ${res.status}`)
  }
  const data = (await res.json()) as Record<string, unknown>
  const id = pick(data, "id", "ID")
  if (!id) throw new Error("Scraper did not return a job id")
  return { id }
}

function pick(data: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = data[key]
    if (typeof value === "string" && value.length > 0) return value
  }
  return undefined
}

function toSummary(data: Record<string, unknown>, fallbackId = ""): ScrapeJobSummary {
  return {
    id: pick(data, "id", "ID") || fallbackId,
    name: pick(data, "name", "Name"),
    status: pick(data, "status", "Status") || "unknown",
  }
}

export async function getJob(id: string): Promise<ScrapeJobSummary> {
  const res = await request("GET", `/api/v1/jobs/${id}`)
  if (res.status === 404) throw new Error(`Scraper job not found: ${id}`)
  if (!res.ok) throw new Error(`Scraper job status failed: HTTP ${res.status}`)
  const data = (await res.json()) as Record<string, unknown>
  return toSummary(data, id)
}

export async function listJobs(): Promise<ScrapeJobSummary[]> {
  const res = await request("GET", "/api/v1/jobs")
  if (!res.ok) throw new Error(`Scraper list jobs failed: HTTP ${res.status}`)
  const data = (await res.json()) as Array<Record<string, unknown>>
  if (!Array.isArray(data)) return []
  return data.map((job) => toSummary(job))
}

export async function hasActiveJob(): Promise<boolean> {
  try {
    const jobs = await listJobs()
    return jobs.some((job) => !isFinishedStatus(job.status))
  } catch {
    return false
  }
}

export async function deleteJob(id: string): Promise<void> {
  const res = await request("DELETE", `/api/v1/jobs/${id}`)
  if (!res.ok && res.status !== 404) {
    throw new Error(`Scraper delete job failed: HTTP ${res.status}`)
  }
}

export async function downloadCsv(id: string, maxBytes?: number): Promise<string> {
  const res = await request("GET", `/api/v1/jobs/${id}/download`, undefined, 60000)
  if (!res.ok) throw new Error(`Scraper download failed: HTTP ${res.status}`)
  if (maxBytes !== undefined) {
    // Reject on the declared length before buffering the body into memory.
    // Servers that omit Content-Length fall through to the caller's row check.
    const declared = Number(res.headers.get("content-length"))
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new CsvTooLargeError(
        `This job's CSV is ${declared} bytes, above the ${maxBytes}-byte ingest limit. Re-run with fewer keywords or a lower depth.`,
        declared,
        maxBytes
      )
    }
  }
  return res.text()
}

export function proxiesFromEnv(): string[] | undefined {
  const raw = process.env.SCRAPER_PROXIES
  if (!raw) return undefined
  const list = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
  return list.length > 0 ? list : undefined
}

export function buildJobRequest(input: {
  keywords: string[]
  coords: GeoCoords
  depth: number
  email: boolean
  maxTime: number
  radius?: number
  name?: string
}): ScrapeJobRequest {
  const body: ScrapeJobRequest = {
    name: input.name || "freelance-client-finder",
    keywords: input.keywords,
    lang: "en",
    zoom: 15,
    lat: input.coords.lat,
    lon: input.coords.lon,
    fast_mode: false,
    radius: input.radius ?? 10000,
    depth: input.depth,
    email: input.email,
    max_time: input.maxTime,
  }
  const proxies = proxiesFromEnv()
  if (proxies) body.proxies = proxies
  return body
}
