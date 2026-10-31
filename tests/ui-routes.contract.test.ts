import fs from "fs"
import path from "path"

const APP_DIR = path.join(process.cwd(), "src", "app")
const SRC_DIR = path.join(process.cwd(), "src")

function walk(dir: string, filter: (file: string) => boolean): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, filter))
    else if (filter(entry.name)) out.push(full)
  }
  return out
}

type Call = { url: string; method: string; file: string; line: number }

function extractCalls(source: string, file: string): Call[] {
  const calls: Call[] = []
  const pattern = /fetch\(\s*(`[^`]*`|"[^"]*"|'[^']*')/g
  let match: RegExpExecArray | null

  while ((match = pattern.exec(source)) !== null) {
    const raw = match[1].slice(1, -1)
    if (!raw.startsWith("/api/")) continue

    const line = source.slice(0, match.index).split("\n").length
    const tail = source.slice(match.index, match.index + 300)
    const methodMatch = tail.match(/method:\s*"([A-Z]+)"/)
    calls.push({ url: raw, method: methodMatch ? methodMatch[1] : "GET", file, line })
  }

  return calls
}

function routeFileFor(url: string): string | null {
  const withoutQuery = url.split("?")[0]
  const segments = withoutQuery.split("/").filter(Boolean)

  let current = APP_DIR
  for (const segment of segments) {
    if (fs.existsSync(path.join(current, segment))) {
      current = path.join(current, segment)
      continue
    }
    const dynamic = fs
      .readdirSync(current, { withFileTypes: true })
      .find((e) => e.isDirectory() && /^\[.*\]$/.test(e.name))
    if (!dynamic) return null
    current = path.join(current, dynamic.name)
  }

  const candidate = path.join(current, "route.ts")
  return fs.existsSync(candidate) ? candidate : null
}

const uiFiles = walk(SRC_DIR, (name) => name.endsWith(".tsx"))
const allCalls: Call[] = uiFiles.flatMap((file) =>
  extractCalls(fs.readFileSync(file, "utf8"), file.replace(`${process.cwd()}\\`, ""))
)

describe("UI fetch calls target real routes", () => {
  it("finds fetch calls to check", () => {
    expect(allCalls.length).toBeGreaterThan(10)
  })

  it("every /api fetch resolves to a route file", () => {
    const missing = allCalls
      .filter((call) => routeFileFor(call.url) === null)
      .map((call) => `${call.file}:${call.line} ${call.method} ${call.url}`)

    expect(missing).toEqual([])
  })

  it("every route exports the HTTP method the UI calls", () => {    const unsupported = allCalls
      .map((call) => {
        const route = routeFileFor(call.url)
        if (!route) return null
        const source = fs.readFileSync(route, "utf8")
        const asFunction = new RegExp(`export\\s+(async\\s+)?function\\s+${call.method}\\b`).test(source)
        const asAlias = new RegExp(`export\\s+const\\s+${call.method}\\s*=`).test(source)
        if (asFunction || asAlias) return null
        const relative = route.replace(`${process.cwd()}\\`, "")
        return `${call.file}:${call.line} calls ${call.method} ${call.url} but ${relative} has no ${call.method} export`
      })
      .filter((entry): entry is string => entry !== null)

    expect(unsupported).toEqual([])
  })
})
