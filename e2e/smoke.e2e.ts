import { test, expect, type Page } from "@playwright/test"

// Smoke suite against the running production server (deploy\start-prod.cmd
// on 127.0.0.1:3002). Read-only except the login/logout round trip, which
// uses the dedicated e2echeck account.

const APP = process.env.E2E_BASE_URL || "http://127.0.0.1:3002"
// Default to the same local deployment; an external landing URL can still be
// supplied explicitly for a staging/production verification run.
const LANDING = process.env.E2E_LANDING_URL || APP
// Credentials for the dedicated test account come from the environment (loaded
// from .env by playwright.config). The password must never live in the repo.
const EMAIL = process.env.E2E_USER_EMAIL
const PASSWORD = process.env.E2E_USER_PASSWORD

test.describe("public site", () => {
  test("landing page renders and links to the legal pages", async ({ page }) => {
    await page.goto(LANDING)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()

    await page.getByRole("link", { name: "Terms" }).click()
    await expect(page).toHaveURL(/\/terms$/)
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible()

    await page.goBack()
    await page.getByRole("link", { name: "Privacy" }).click()
    await expect(page).toHaveURL(/\/privacy$/)
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible()
  })

  test("an invalid unsubscribe link explains itself", async ({ page }) => {
    await page.goto(`${APP}/unsubscribe?token=bogus.token`)
    await expect(
      page.getByText("This unsubscribe link is invalid or incomplete")
    ).toBeVisible()
  })
})

test.describe("signed-in app", () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    if (!EMAIL || !PASSWORD) {
      throw new Error(
        "E2E_USER_EMAIL and E2E_USER_PASSWORD must be set (add them to .env — see .env.example)"
      )
    }
    page = await browser.newPage()
    await page.goto(`${APP}/login`)
    await page.locator("#email").fill(EMAIL)
    await page.locator("#password").fill(PASSWORD)
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
  })

  test.afterAll(async () => {
    await page.close()
  })

  test("core pages render for a signed-in user", async () => {
    const pages: Array<[string, string]> = [
      ["/find-clients", "Find Clients"],
      ["/leads", "Leads"],
      ["/pipeline", "Pipeline"],
      ["/outreach", "Outreach"],
      ["/email-accounts", "Email Accounts"],
      ["/billing", "Billing"],
      ["/billing/usage", "Usage"],
      ["/notifications", "Notifications"],
      ["/campaigns", "Campaigns"],
    ]
    for (const [path, heading] of pages) {
      await page.goto(`${APP}${path}`)
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
    }
  })

  test("billing shows the plan tiers without granting anything", async () => {
    await page.goto(`${APP}/billing`)
    await expect(page.getByRole("heading", { level: 3, name: "Free" })).toBeVisible()
    await expect(page.getByRole("heading", { level: 3, name: "Pro" })).toBeVisible()
    await expect(page.getByRole("heading", { level: 3, name: "Business" })).toBeVisible()
  })

  test("email accounts offers the mailbox dialog", async () => {
    await page.goto(`${APP}/email-accounts`)
    await page.getByRole("button", { name: "Connect mailbox" }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await expect(page.locator("#smtp-host")).toBeVisible()
  })

  test("dashboard pages render without browser errors", async () => {
    const errors: string[] = []
    const pageErrors: string[] = []
    page.on("pageerror", (error) => pageErrors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text())
    })
    for (const path of ["/dashboard", "/find-clients", "/leads", "/outreach", "/settings"]) {
      await page.goto(`${APP}${path}`)
      await page.waitForLoadState("networkidle")
    }
    expect(pageErrors).toEqual([])
    expect(errors).toEqual([])
  })

  test("logging out returns to the login page", async () => {
    await page.goto(`${APP}/dashboard`)
    await page.getByRole("button", { name: "Log out" }).click()
    await expect(page).toHaveURL(/\/login$/)
  })
})
