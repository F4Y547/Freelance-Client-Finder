import fs from "fs"
import path from "path"

const PAGES = [
  "leads/page.tsx",
  "leads/[id]/page.tsx",
  "pipeline/page.tsx",
  "campaigns/page.tsx",
  "outreach/page.tsx",
  "profile/page.tsx",
  "settings/page.tsx",
  "find-clients/page.tsx",
  "find-clients/[id]/page.tsx",
  "billing/page.tsx",
  "email-accounts/page.tsx",
  "admin/page.tsx",
]

const read = (relative: string) =>
  fs.readFileSync(path.join(process.cwd(), "src", "app", "(dashboard)", relative), "utf8")

type Handler = { page: string; name: string; body: string }

function mutationHandlers(): Handler[] {
  const handlers: Handler[] = []
  for (const page of PAGES) {
    const text = read(page)
    const pattern = /(?:const (handle\w+) = async|async function (handle\w+))[\s\S]*?\n  \}/g
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text)) !== null) {
      const name = match[1] ?? match[2]
      const body = match[0]
      if (!/\bfetch\(/.test(body)) continue
      if (!/method:\s*"(POST|PATCH|PUT|DELETE)"/.test(body)) continue
      handlers.push({ page, name, body })
    }
  }
  return handlers
}

const handlers = mutationHandlers()

describe("every page mutation reports failure", () => {
  it("collects the mutation handlers", () => {
    expect(handlers.length).toBeGreaterThan(12)
  })

  it.each(handlers.map((h) => [`${h.page} ${h.name}`, h.body]))(
    "%s checks the response before claiming success",
    (_label, body) => {
      const hasGuard = /if \(!res\.ok\)|\} else \{/.test(body)
      expect(hasGuard).toBe(true)
    }
  )

  it.each(handlers.map((h) => [`${h.page} ${h.name}`, h.body]))(
    "%s surfaces the server error message",
    (_label, body) => {
      const hasMessage = /data\?\.error \|\||data\.error \|\|/.test(body)
      expect(hasMessage).toBe(true)
    }
  )

  it("no handler swallows the failure in a console log", () => {
    const silent = handlers.filter(
      (h) => /catch\s*(\([^)]*\))?\s*\{\s*console\.(error|log)/.test(h.body)
    )
    expect(silent.map((h) => `${h.page} ${h.name}`)).toEqual([])
  })
})
