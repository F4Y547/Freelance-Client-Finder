import * as Sentry from "@sentry/nextjs"

// Route handlers catch their own errors and answer with a 500 JSON body, so
// Next's onRequestError hook never sees them. Call this in the generic catch
// branch so swallowed server errors still reach Sentry. Monitoring must never
// break a request, hence the guard.
export function captureRouteError(error: unknown): void {
  try {
    Sentry.captureException(error)
  } catch {
    // intentionally empty
  }
}
