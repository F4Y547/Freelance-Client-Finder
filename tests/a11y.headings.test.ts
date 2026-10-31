export {}

import fs from "fs"
import path from "path"

const APP_DIR = path.join(process.cwd(), "src", "app")

function pageFiles(dir: string = APP_DIR, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) pageFiles(full, out)
    else if (entry.name === "page.tsx") out.push(full)
  }
  return out
}

// Pages that only redirect render no UI, so they need no heading of their own.
const pages = pageFiles().filter((f) => {
  if (f.endsWith(path.join("(auth)", "page.tsx"))) return false
  const text = fs.readFileSync(f, "utf8")
  return !/redirect\(/.test(text)
})

describe("pages expose a top-level heading", () => {
  it("finds the dashboard pages", () => {
    expect(pages.length).toBeGreaterThan(10)
  })

  it.each(pages.map((p) => [path.relative(process.cwd(), p), fs.readFileSync(p, "utf8")]))(
    "%s has an h1",
    (_name, text) => {
      expect(text).toMatch(/<h1[\s>]/)
    }
  )

  it.each(pages.map((p) => [path.relative(process.cwd(), p), fs.readFileSync(p, "utf8")]))(
    "%s does not skip from h1 to h2 with no h1 in between",
    (_name, text) => {
      const firstH2 = text.indexOf("<h2")
      if (firstH2 === -1) return
      expect(firstH2).toBeGreaterThan(text.indexOf("<h1"))
    }
  )
})

describe("auth pages use real headings", () => {
  it.each(["login", "register", "forgot-password", "reset-password"])("%s titles the page with an h1", (page) => {
    const text = fs.readFileSync(path.join(APP_DIR, "(auth)", page, "page.tsx"), "utf8")
    expect(text).toMatch(/<h1[\s>]/)
  })

  it("documents the page language for screen readers", () => {
    const layout = fs.readFileSync(path.join(APP_DIR, "layout.tsx"), "utf8")
    expect(layout).toContain('<html lang="en">')
  })
})
