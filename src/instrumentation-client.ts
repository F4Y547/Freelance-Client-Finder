import * as Sentry from "@sentry/nextjs"

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN

Sentry.init({
  dsn,
  enabled: Boolean(dsn) && process.env.NODE_ENV !== "test",
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0,
  dataCollection: { userInfo: false },
  debug: process.env.SENTRY_DEBUG === "1",
})
