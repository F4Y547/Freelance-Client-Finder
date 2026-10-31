export interface ScrapeJobRequest {
  name: string
  keywords: string[]
  lat: string
  lon: string
  lang?: string
  zoom?: number
  radius?: number
  fast_mode?: boolean
  depth?: number
  email?: boolean
  max_time: number
  proxies?: string[]
}

export type ScrapeJobStatus = "pending" | "working" | "ok" | "error" | "failed" | "cancelled"

const SUCCESS_STATUSES = new Set(["ok", "done", "finished", "success", "completed"])
const FAILURE_STATUSES = new Set([
  "error",
  "failed",
  "failure",
  "cancelled",
  "canceled",
  "aborted",
  "timeout",
])

export function isSuccessStatus(status: string): boolean {
  return SUCCESS_STATUSES.has(status.toLowerCase())
}

export function isFailureStatus(status: string): boolean {
  return FAILURE_STATUSES.has(status.toLowerCase())
}

export function isFinishedStatus(status: string): boolean {
  const value = status.toLowerCase()
  return SUCCESS_STATUSES.has(value) || FAILURE_STATUSES.has(value)
}

export interface ScrapeJob {
  id: string
  status: ScrapeJobStatus | string
}

export interface ScrapeJobSummary {
  id: string
  name?: string
  status: ScrapeJobStatus | string
}

export interface ScrapedRow {
  title: string
  phone: string
  emails: string
  website: string
  category: string
  address: string
  review_rating: string
  review_count: string
  latitude: string
  longitude: string
  place_id: string
  cid: string
  link: string
}

export interface GeoCoords {
  lat: string
  lon: string
}

export class ScraperUnavailableError extends Error {
  constructor(message = "Google Maps scraper is not reachable") {
    super(message)
    this.name = "ScraperUnavailableError"
  }
}

export class ScraperJobError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ScraperJobError"
  }
}

export class CsvTooLargeError extends Error {
  readonly bytes: number
  readonly limit: number
  constructor(message: string, bytes: number, limit: number) {
    super(message)
    this.name = "CsvTooLargeError"
    this.bytes = bytes
    this.limit = limit
  }
}
