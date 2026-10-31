export {}

import fs from "fs"
import path from "path"

const PROFILE = path.join(process.cwd(), "src", "app", "(dashboard)", "profile", "page.tsx")
const CAMPAIGNS = path.join(process.cwd(), "src", "app", "(dashboard)", "campaigns", "page.tsx")
const SETTINGS = path.join(process.cwd(), "src", "app", "(dashboard)", "settings", "page.tsx")

const profile = () => fs.readFileSync(PROFILE, "utf8")
const campaigns = () => fs.readFileSync(CAMPAIGNS, "utf8")
const settings = () => fs.readFileSync(SETTINGS, "utf8")

describe("profile page will not overwrite a profile it failed to load", () => {
  it("records a load failure instead of ignoring a non-OK response", () => {
    const text = profile()
    expect(text).toContain("const [loadError, setLoadError] = useState")
    expect(text).toContain("if (!res.ok) {")
    expect(text).toContain("setLoadError(")
  })

  it("does not swallow the profile request error", () => {
    const text = profile()
    const fetchProfile = text.slice(text.indexOf("async function fetchProfile"), text.indexOf("async function fetchCompleteness"))
    expect(fetchProfile).toContain("Couldn't load your profile. Check your connection and try again.")
    expect(fetchProfile).not.toMatch(/catch \(e\)/)
  })

  it("may still ignore a failure in the secondary completeness request", () => {
    // Completeness only drives a progress indicator, so failing it cannot lose data.
    const text = profile()
    const completeness = text.slice(text.indexOf("async function fetchCompleteness"))
    expect(completeness).toContain("catch")
  })

  it("replaces the editable form with an explanation when the load failed", () => {
    const text = profile()
    expect(text).toMatch(/if \(loadError\)/)
    expect(text).toMatch(/if \(loadError\)[\s\S]*?Save Profile/)
    expect(text).toMatch(/if \(loadError\)[\s\S]*?role="alert"/)
  })

  it("tells the user their profile is not loaded so cannot be edited", () => {
    expect(profile()).toContain("cannot be edited safely")
  })

  it("distinguishes an expired session from a generic failure", () => {
    expect(profile()).toContain("Your session has expired")
  })

  it("still allows editing when the account simply has no profile yet", () => {
    const text = profile()
    expect(text).toContain("if (data.profile) {")
    expect(text).toContain("setLoadError(null)")
  })
})

describe("settings page will not overwrite settings it failed to load", () => {
  it("records a failure for the account request", () => {
    expect(settings()).toContain("Couldn't load your account.")
  })

  it("records a failure for the settings request instead of silently keeping defaults", () => {
    const text = settings()
    expect(text).toContain("Couldn't load your settings.")
    expect(text).not.toContain("if (!res.ok) return")
  })

  it("checks the account response before reading the user", () => {
    const text = settings()
    const load = text.slice(text.indexOf("async function load()"))
    expect(load.indexOf("if (!res.ok)")).toBeLessThan(load.indexOf("data.user"))
  })

  it("hides the forms when the load failed", () => {
    const text = settings()
    expect(text).toMatch(/if \(pageError\)/)
    expect(text).toContain("cannot be changed safely")
    const gate = text.indexOf("if (pageError)")
    expect(gate).toBeLessThan(text.indexOf("Save Follow-Up Settings"))
  })

  it("clears the error once a load succeeds", () => {
    expect(settings()).toContain("setLoadError(null)")
  })
})

describe("campaigns page reports a failed load", () => {  it("distinguishes failure from an empty list", () => {
    const text = campaigns()
    expect(text).toContain("const [loadError, setLoadError] = useState")
    expect(text).toMatch(/!loading && loadError &&/)
    expect(text).toMatch(/!loading && !loadError && campaigns\.length === 0/)
  })

  it("guards the refetch against stale responses", () => {
    const text = campaigns()
    expect(text).toContain("const request = track()")
    expect(text).toContain("if (!request.isLatest()) return")
  })
})
