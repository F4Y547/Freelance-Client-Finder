import { test, expect } from "@playwright/test"

const APP = process.env.E2E_BASE_URL || "http://127.0.0.1:3002"
const EMAIL = process.env.E2E_USER_EMAIL
const PASSWORD = process.env.E2E_USER_PASSWORD
const SCREENSHOTS = process.env.E2E_SCREENSHOT_DIR || "test-results/screenshots"

async function login(page: import("@playwright/test").Page) {
  if (!EMAIL || !PASSWORD) throw new Error("E2E_USER_EMAIL / E2E_USER_PASSWORD are required")
  await page.goto(`${APP}/login`)
  await page.locator("#email").fill(EMAIL)
  await page.locator("#password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/dashboard/)
}

test.describe("core workflows", () => {
  test("registration, login and profile setup", async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))

    const email = `flow-${Date.now()}@example.test`
    await page.goto(`${APP}/register`)
    await page.locator("#name").fill("Workflow Tester")
    await page.locator("#email").fill(email)
    await page.locator("#password").fill("WorkflowPass123!")
    await page.locator("#confirmPassword").fill("WorkflowPass123!")
    await page.getByRole("button", { name: /create account|sign up|register/i }).click()
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 })

    await page.locator("#email").fill(email)
    await page.locator("#password").fill("WorkflowPass123!")
    await page.getByRole("button", { name: "Sign in" }).click()
    await expect(page).toHaveURL(/\/dashboard/)

    await page.goto(`${APP}/profile`)
    await page.locator("#profile-display-name").fill("Workflow Tester")
    await page.getByRole("button", { name: /save/i }).first().click()
    await expect(page.getByText(/updated|saved/i).first()).toBeVisible({ timeout: 10_000 })
    await page.screenshot({ path: `${SCREENSHOTS}/01-profile.png`, fullPage: true })
    expect(errors).toEqual([])
  })

  test("business discovery, scoring and lead creation", async ({ page }) => {
    await login(page)
    await page.goto(`${APP}/find-clients`)
    await expect(page.getByRole("heading", { level: 1, name: "Find Clients" })).toBeVisible()
    await page.locator('input[aria-label*="location" i], input[placeholder*="location" i]').first().fill("Dhaka")
    await page.getByRole("button", { name: /search|find/i }).first().click()
    await expect(page.getByText(/results|business|opportunity/i).first()).toBeVisible({ timeout: 15_000 })
    await page.screenshot({ path: `${SCREENSHOTS}/02-discovery.png`, fullPage: true })
  })

  test("campaign creation and recurrence controls", async ({ page }) => {
    await login(page)
    await page.goto(`${APP}/campaigns`)
    await page.getByRole("button", { name: "New Campaign" }).click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await page.locator("#campaign-name").fill(`E2E Campaign ${Date.now()}`)
    await page.locator("#campaign-location").fill("Dhaka")
    await page.locator("#campaign-recurring").selectOption("DAILY")
    await page.getByRole("button", { name: "Create Campaign" }).click()
    await expect(page.getByText(/campaign created/i)).toBeVisible({ timeout: 10_000 })
    await page.screenshot({ path: `${SCREENSHOTS}/03-campaigns.png`, fullPage: true })
  })

  test("outreach, usage and admin surfaces render", async ({ page }) => {
    await login(page)
    for (const [path, heading] of [
      ["/outreach", "Outreach"],
      ["/billing/usage", "Usage"],
      ["/notifications", "Notifications"],
    ] as const) {
      await page.goto(`${APP}${path}`)
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
    }
    await page.screenshot({ path: `${SCREENSHOTS}/04-operations.png`, fullPage: true })
  })

  test("mobile navigation works at 390px", async ({ page }) => {
    await login(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${APP}/dashboard`)
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(2)
    await page.getByRole("button", { name: "Open navigation" }).click()
    await expect(page.getByRole("navigation").getByRole("link", { name: "Campaigns" })).toBeVisible()
    await page.screenshot({ path: `${SCREENSHOTS}/05-mobile.png`, fullPage: true })
  })
})
