Object.assign(process.env, {
  DATABASE_URL: "file:./test.db",
  JWT_SECRET: "test-secret-for-route-tests",
  EMAIL_WEBHOOK_SECRET: "test-webhook-secret",
  NODE_ENV: "test",
  // Force template outreach in tests unless a suite opts in explicitly,
  // so a real AI key in the shell/environment can never be called from jest.
  AI_PROVIDER: "off",
})
