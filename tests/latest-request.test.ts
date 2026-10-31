export {}

import fs from "fs"
import path from "path"
import { createRequestTracker } from "@/hooks/useLatestRequest"

const HOOK = path.join(process.cwd(), "src", "hooks", "useLatestRequest.ts")
const LEADS = path.join(process.cwd(), "src", "app", "(dashboard)", "leads", "page.tsx")
const FIND = path.join(process.cwd(), "src", "app", "(dashboard)", "find-clients", "page.tsx")

describe("request tracking", () => {
  it("marks only the newest request as current", () => {
    const track = createRequestTracker()

    const first = track()
    expect(first.isLatest()).toBe(true)

    const second = track()
    expect(second.isLatest()).toBe(true)
    expect(first.isLatest()).toBe(false)
  })

  it("rejects every request but the last, whatever order they resolve in", () => {
    const track = createRequestTracker()

    const a = track()
    const b = track()
    const c = track()

    expect(c.isLatest()).toBe(true)
    expect(b.isLatest()).toBe(false)
    expect(a.isLatest()).toBe(false)
  })

  it("lets a late slow response be discarded rather than overwrite newer data", () => {
    const track = createRequestTracker()
    const committed: string[] = []

    const slow = track("old results")
    const fast = track("new results")

    // The newer request resolves and commits first.
    if (fast.isLatest()) committed.push(fast.value as string)
    // The older request then resolves late; it must be ignored.
    if (slow.isLatest()) committed.push(slow.value as string)

    expect(committed).toEqual(["new results"])
  })

  it("carries the value it was given", () => {
    const track = createRequestTracker()
    const request = track({ leads: [1, 2, 3] })
    expect(request.value).toEqual({ leads: [1, 2, 3] })
  })

  it("gives every request a distinct id", () => {
    const track = createRequestTracker()
    const ids = [track().id, track().id, track().id]
    expect(new Set(ids).size).toBe(3)
  })
})

describe("pages that refetch on filter changes guard against stale responses", () => {
  it("the leads page tracks each request and checks it before committing", () => {
    const text = fs.readFileSync(LEADS, "utf8")
    expect(text).toContain("useLatestRequest")
    expect(text).toContain("const request = track()")
    expect(text).toMatch(/if \(!request\.isLatest\(\)\) return/)
  })

  it("the leads page also guards the finally block so loading does not clear early", () => {
    expect(fs.readFileSync(LEADS, "utf8")).toContain("if (request.isLatest()) setLoading(false)")
  })

  it("find-clients guards its search results", () => {
    const text = fs.readFileSync(FIND, "utf8")
    expect(text).toContain("useLatestRequest")
    expect(text).toMatch(/if \(!request\.isLatest\(\)\) return/)
  })

  it("the hook lives in a client module", () => {
    expect(fs.readFileSync(HOOK, "utf8")).toContain('"use client"')
  })
})
