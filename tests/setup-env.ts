// Tests run against a dedicated Postgres database supplied by CI/local env.
// Never fall back to DATABASE_URL: that would let resetDb() wipe real data.
if (!process.env.TEST_DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL must point at a disposable Postgres database")
}

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  JWT_SECRET: "test-secret-for-route-tests",
  EMAIL_WEBHOOK_SECRET: "test-webhook-secret",
  NODE_ENV: "test",
  // Force template outreach in tests unless a suite opts in explicitly,
  // so a real AI key in the shell/environment can never be called from jest.
  AI_PROVIDER: "off",
})

// Optional integration coverage for the distributed limiter/queue. CI supplies
// TEST_REDIS_URL; local runs without Redis keep the database fallback.
if (process.env.TEST_REDIS_URL) {
  process.env.REDIS_URL = process.env.TEST_REDIS_URL
}
