import { createHash } from "node:crypto"
import { db } from "./db"
import { redisRateLimit } from "./redis"

const WINDOW_MS = 60_000

/**
 * Shared rate limiter for credential endpoints. Keyed by a hash of the action
 * and the account being targeted, so an attacker cannot lock out unrelated
 * users (the flaw of a global in-memory bucket) and cannot mint new buckets by
 * rotating a header. Stored in Postgres so it works across app instances.
 */
export async function consumeCredentialLimit(action: string, subject: string, limit: number): Promise<boolean> {
  const key = createHash("sha256").update(`${action}:${subject.toLowerCase()}`).digest("hex")
  const windowStart = new Date(Math.floor(Date.now() / WINDOW_MS) * WINDOW_MS)

  // Redis is the authoritative shared limiter when configured; the DB counter
  // below is the fallback for single-instance and Redis-outage deployments.
  const distributed = await redisRateLimit(`cf:rl:${key}`, limit, WINDOW_MS)
  if (distributed !== null) return distributed

  try {
    const counter = await db.rateLimitCounter.upsert({
      where: { key_windowStart: { key, windowStart } },
      create: { key, windowStart, count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true },
    })

    // Cheap opportunistic cleanup; no cron job required.
    if (Math.random() < 0.02) {
      await db.rateLimitCounter
        .deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 10 * WINDOW_MS) } } })
        .catch(() => {})
    }

    return counter.count <= limit
  } catch {
    // Availability beats strictness: a database outage must not lock every
    // user out of their account. bcrypt still bounds the cost of an attempt.
    return true
  }
}
