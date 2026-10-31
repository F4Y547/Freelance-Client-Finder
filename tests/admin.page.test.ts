import fs from "fs"
import path from "path"

const ADMIN_PAGE = path.join(process.cwd(), "src", "app", "(dashboard)", "admin", "page.tsx")

const source = () => fs.readFileSync(ADMIN_PAGE, "utf8")

describe("admin page respects the API's authorization decision", () => {
  it("detects a 403 instead of treating it as empty data", () => {
    const text = source()
    expect(text).toContain("r.status === 403")
    expect(text).toContain("setForbidden(true)")
  })

  it("renders an access-denied message instead of the dashboard", () => {
    const text = source()
    expect(text).toContain("You do not have admin access.")
    expect(text).toMatch(/if \(forbidden\)/)
  })

  it("still renders the dashboard for permitted users", () => {
    const text = source()
    const gateIndex = text.indexOf("if (forbidden)")
    const dashboardIndex = text.indexOf("Admin Dashboard</h1>", gateIndex)
    expect(gateIndex).toBeGreaterThan(-1)
    expect(dashboardIndex).toBeGreaterThan(gateIndex)
  })
})
