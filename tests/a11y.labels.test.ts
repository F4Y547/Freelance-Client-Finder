export {}

import fs from "fs"
import path from "path"

const ROOT = path.join(process.cwd(), "src")

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.name.endsWith(".tsx")) out.push(full)
  }
  return out
}

// The Label component definition itself renders a bare <label> element.
const files = walk(ROOT).filter((f) => path.basename(f) !== "label.tsx")

type Finding = { file: string; label: string }

function unassociatedLabels(): Finding[] {
  const findings: Finding[] = []
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8")
    for (const match of text.matchAll(/<Label([^>]*)>/g)) {
      const attrs = match[1]
      const hasFor = /\bhtmlFor=/.test(attrs)
      const hasId = /\bid=/.test(attrs)
      if (!hasFor && !hasId) {
        findings.push({ file: path.relative(process.cwd(), file), label: match[0] })
      }
    }
  }
  return findings
}

function duplicateIds(): { file: string; id: string }[] {
  const found: { file: string; id: string }[] = []
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8")
    const ids = [...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    const seen = new Set<string>()
    for (const id of ids) {
      if (seen.has(id)) found.push({ file: path.relative(process.cwd(), file), id })
      seen.add(id)
    }
  }
  return found
}

function danglingLabels(): Finding[] {
  const dangling: Finding[] = []
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8")
    const ids = new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
    for (const match of text.matchAll(/<Label[^>]*htmlFor="([^"]+)"/g)) {
      if (!ids.has(match[1])) {
        dangling.push({ file: path.relative(process.cwd(), file), label: match[1] })
      }
    }
  }
  return dangling
}

describe("form labels are associated with their controls", () => {
  it("scans the component tree", () => {
    expect(files.length).toBeGreaterThan(15)
  })

  it("every Label is either linked to a control or names a group", () => {
    expect(unassociatedLabels()).toEqual([])
  })

  it("no htmlFor points at a control that does not exist", () => {
    expect(danglingLabels()).toEqual([])
  })

  it("no element ids are duplicated within a file", () => {
    expect(duplicateIds()).toEqual([])
  })
})
