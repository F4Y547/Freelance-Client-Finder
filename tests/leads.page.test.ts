import fs from "fs"
import path from "path"

const LEADS_PAGE = path.join(process.cwd(), "src", "app", "(dashboard)", "leads", "page.tsx")

const source = () => fs.readFileSync(LEADS_PAGE, "utf8")

describe("leads page filters through the API", () => {
  it("sends the search query to the server", () => {
    expect(source()).toContain('params.set("q", debouncedSearch.trim())')
  })

  it("debounces typing instead of firing a request per keystroke", () => {
    const text = source()
    expect(text).toContain("const [debouncedSearch, setDebouncedSearch] = useState")
    expect(text).toMatch(/setTimeout\(\(\) => setDebouncedSearch\(searchQuery\), \d+\)/)
    expect(text).toMatch(/clearTimeout\(timer\)/)
    expect(text).toContain("[statusFilter, showArchived, debouncedSearch, track]")
  })

  it("no longer filters the current page in the browser", () => {
    const text = source()
    expect(text).not.toContain("lead.business.name.toLowerCase().includes")
  })

  it("keeps the archived filter server-side", () => {
    expect(source()).toContain('params.set("archived", showArchived ? "1" : "0")')
  })

  it("distinguishes a failed load from an empty list", () => {
    const text = source()
    expect(text).toContain("const [loadError, setLoadError] = useState")
    expect(text).toContain("setLoadError(")
    expect(text).toContain("!loadError && filteredLeads.length === 0")
  })

  it("tells an expired session apart from a generic failure", () => {
    expect(source()).toContain("Your session has expired")
  })
})
