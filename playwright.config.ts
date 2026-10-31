import { defineConfig } from "@playwright/test"
import { loadEnvConfig } from "@next/env"

// The smoke suite needs the E2E test account's credentials. Load the project's
// .env files (never committed) instead of hardcoding the password in the repo,
// mirroring how the Next server itself reads them. Existing env vars win.
loadEnvConfig(process.cwd(), false)

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://127.0.0.1:3002",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
})
