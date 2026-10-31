export {}

import fs from "fs"
import path from "path"

const ROOT = path.join(process.cwd(), "src")
const SCAN_DIRS = [path.join(ROOT, "app"), path.join(ROOT, "components")]

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.name.endsWith(".tsx")) out.push(full)
  }
  return out
}

const files = SCAN_DIRS.flatMap((dir) => walk(dir))

function unlabelledIconButtons() {
  const found: string[] = []
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n")
    for (let i = 0; i < lines.length; i++) {
      if (!/size="icon"/.test(lines[i])) continue
      const block = lines.slice(i, i + 6).join("\n")
      if (/aria-label|aria-hidden/.test(block)) continue
      if (/onClick=/.test(block)) {
        found.push(`${path.relative(process.cwd(), file)}:${i + 1}`)
      }
    }
  }
  return found
}

// Raw <button>/<Button> controls whose only child is an icon: no text in the
// window means no accessible name. Handles multi-line opening tags.
function rawIconOnlyButtons() {
  const found: string[] = []
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n")
    for (let i = 0; i < lines.length; i++) {
      if (!/<(button|Button)\b/.test(lines[i])) continue
      if (/aria-label|aria-hidden/.test(lines[i])) continue

      let tagEnd = -1
      for (let j = i; j < lines.length && j < i + 12; j++) {
        const end = lines[j].replace(/\s+$/, "")
        if (end.endsWith("=>")) continue
        if (end.endsWith(">")) {
          tagEnd = j
          break
        }
      }
      if (tagEnd === -1) continue

      const opening = lines.slice(i, tagEnd + 1).join(" ")
      if (!/onClick/.test(opening)) continue
      if (/aria-label|aria-hidden/.test(opening)) continue

      const openLine = lines[tagEnd]
      let children = openLine.slice(openLine.lastIndexOf(">") + 1)
      let closed = /<\/(button|Button)>/.test(children)
      for (let k = tagEnd + 1; !closed && k < lines.length && k < tagEnd + 15; k++) {
        children += "\n" + lines[k]
        if (/<\/(button|Button)>/.test(lines[k])) closed = true
      }
      children = children.replace(/<\/(button|Button)>\s*$/, "")
      const visible = children.replace(/<[^>]*>/g, "").replace(/\s+/g, "")
      if (/[A-Za-z]{2,}/.test(visible)) continue
      if (/<[A-Z][A-Za-z0-9]*/.test(children)) {
        found.push(`${path.relative(process.cwd(), file)}:${i + 1}`)
      }
    }
  }
  return found
}

describe("icon-only controls are accessible", () => {
  it("scans the app and components", () => {
    expect(files.length).toBeGreaterThan(15)
  })

  it("no interactive icon button is missing a label", () => {
    expect(unlabelledIconButtons()).toEqual([])
  })

  it("no raw icon-only button is missing a label", () => {
    expect(rawIconOnlyButtons()).toEqual([])
  })

  it("template actions describe which template they act on", () => {
    const page = fs.readFileSync(
      path.join(ROOT, "app", "(dashboard)", "outreach", "page.tsx"),
      "utf8"
    )
    expect(page).toContain("aria-label={`Preview ${template.name}`}")
    expect(page).toContain("aria-label={`Delete ${template.name}`}")
  })

  it("saving a lead names the business", () => {
    // The list (and its save button) was split out of the find-clients page.
    const page = fs.readFileSync(
      path.join(ROOT, "components", "find-clients", "business-list.tsx"),
      "utf8"
    )
    expect(page).toContain("aria-label={`Save ${business.name} as a lead`}")
  })

  it("the notification link does not contain a focusable unnamed button", () => {
    const header = fs.readFileSync(path.join(ROOT, "components", "layout", "header.tsx"), "utf8")
    expect(header).toContain('aria-hidden="true" tabIndex={-1}')
  })

  it("no dead icon-only controls remain", () => {
    const campaigns = fs.readFileSync(
      path.join(ROOT, "app", "(dashboard)", "campaigns", "page.tsx"),
      "utf8"
    )
    const outreach = fs.readFileSync(
      path.join(ROOT, "app", "(dashboard)", "outreach", "page.tsx"),
      "utf8"
    )
    expect(campaigns).not.toContain("MoreVertical")
    expect(outreach).not.toMatch(/<Edit\b/)
  })
})
