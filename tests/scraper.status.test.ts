import fs from "fs"
import path from "path"
import {
  isSuccessStatus,
  isFailureStatus,
  isFinishedStatus,
} from "@/lib/scraper/types"

const DIALOG = path.join(process.cwd(), "src", "components", "scrape-dialog.tsx")
const INGEST_ROUTE = path.join(
  process.cwd(),
  "src",
  "app",
  "api",
  "scrape",
  "[id]",
  "ingest",
  "route.ts"
)

describe("scraper job status vocabulary", () => {
  it("treats ok and its synonyms as success", () => {
    for (const status of ["ok", "OK", "done", "finished", "success", "completed"]) {
      expect(isSuccessStatus(status)).toBe(true)
      expect(isFailureStatus(status)).toBe(false)
      expect(isFinishedStatus(status)).toBe(true)
    }
  })

  it("treats error and its synonyms as failure", () => {
    for (const status of [
      "error",
      "Error",
      "failed",
      "failure",
      "cancelled",
      "canceled",
      "aborted",
      "timeout",
    ]) {
      expect(isFailureStatus(status)).toBe(true)
      expect(isSuccessStatus(status)).toBe(false)
      expect(isFinishedStatus(status)).toBe(true)
    }
  })

  it("treats in-progress states as neither finished nor terminal", () => {
    for (const status of ["pending", "working", "queued", "running", "in_progress", "new"]) {
      expect(isSuccessStatus(status)).toBe(false)
      expect(isFailureStatus(status)).toBe(false)
      expect(isFinishedStatus(status)).toBe(false)
    }
  })
})

describe("consumers of the status vocabulary", () => {
  const dialog = () => fs.readFileSync(DIALOG, "utf8")
  const ingest = () => fs.readFileSync(INGEST_ROUTE, "utf8")

  it("the dialog no longer hardcodes a single failure string", () => {
    const text = dialog()
    expect(text).toContain("isSuccessStatus(statusData.status)")
    expect(text).toContain("isFailureStatus(statusData.status)")
    expect(text).not.toContain('statusData.status === "failed"')
  })

  it("the dialog imports the shared helpers rather than duplicating them", () => {
    expect(dialog()).toContain('from "@/lib/scraper/types"')
  })

  it("the ingest route accepts every success status the scraper may report", () => {
    const text = ingest()
    expect(text).toContain("isSuccessStatus")
    expect(text).not.toContain('job.status !== "ok"')
  })
})
