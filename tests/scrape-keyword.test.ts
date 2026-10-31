import fs from "fs"
import path from "path"

const PAGE = path.join(process.cwd(), "src", "app", "(dashboard)", "find-clients", "page.tsx")
const DIALOG = path.join(process.cwd(), "src", "components", "scrape-dialog.tsx")

const page = () => fs.readFileSync(PAGE, "utf8")
const dialog = () => fs.readFileSync(DIALOG, "utf8")

describe("scrape keyword is a real search query", () => {
  it("does not prefix the location with filler words", () => {
    expect(page()).not.toContain("`businesses in ${searchQuery}`")
  })

  it("uses the bare location when no category is chosen", () => {
    expect(page()).toContain("searchQuery.trim()")
  })

  it("keeps a Maps-style query when a category is chosen", () => {
    expect(page()).toContain("`${selectedCategory} in ${searchQuery}`.trim()")
  })

  it("passes the location separately so it is not duplicated", () => {
    expect(page()).toContain("initialLocation={searchQuery}")
  })

  it("seeds the dialog with the keyword as given", () => {
    expect(dialog()).toContain("setKeywords([initialKeyword])")
  })
})
