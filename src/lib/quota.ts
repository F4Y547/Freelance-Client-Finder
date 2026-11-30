import { db } from "./db"

/** Atomic per-user daily send counter (count-then-send is racy). */
export async function consumeSendQuota(
  userId: string,
  dayKey: string,
  limit: number,
  refund = false
): Promise<boolean> {
  const key = `${userId}:send:${dayKey}`
  try {
    const counter = await db.usageCounter.upsert({
      where: { key },
      create: { key, count: refund ? 0 : 1 },
      update: { count: { increment: refund ? -1 : 1 } },
      select: { count: true },
    })
    // A denied attempt must not consume quota: undo the increment so a user
    // who retries after upgrading (or after a failed send) is not penalised.
    if (!refund && counter.count > limit) {
      await db.usageCounter.update({ where: { key }, data: { count: { decrement: 1 } } }).catch(() => {})
      return false
    }
    return true
  } catch {
    return true
  }
}

export type QuotaAction = "search" | "lead" | "ai" | "send"

/** Daily allowances by plan. Keep the marketing copy in sync with these. */
const LIMITS: Record<QuotaAction, Record<string, number>> = {
  search: { FREE: 10, PRO: 100, BUSINESS: 500, AGENCY: 500 },
  lead: { FREE: 50, PRO: 500, BUSINESS: 5000, AGENCY: 5000 },
  ai: { FREE: 5, PRO: 50, BUSINESS: 200, AGENCY: 200 },
  // The send limit is capped by the user's own setting before this is called.
  send: { FREE: 10, PRO: 50, BUSINESS: 100, AGENCY: 200 },
}

export function usageLimitsFor(plan: string) {
  const key = plan in LIMITS.send ? plan : "FREE"
  return {
    search: LIMITS.search[key] ?? LIMITS.search.FREE,
    lead: LIMITS.lead[key] ?? LIMITS.lead.FREE,
    ai: LIMITS.ai[key] ?? LIMITS.ai.FREE,
    send: LIMITS.send[key] ?? LIMITS.send.FREE,
  }
}

/**
 * Atomically consume `amount` units of a per-user daily quota. The counter is
 * stored so it works across instances and restarts; a DB outage fails open
 * (availability beats strictness) while bcrypt/SMTP work still bounds cost.
 */
export async function consumeDailyQuota(
  userId: string,
  action: QuotaAction,
  amount = 1
): Promise<{ allowed: boolean; limit: number }> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } })
  const plan = user?.plan ?? "FREE"
  const limit = LIMITS[action][plan] ?? LIMITS[action].FREE
  const day = new Date().toISOString().slice(0, 10)
  const key = `${userId}:${action}:${day}`

  try {
    const counter = await db.usageCounter.upsert({
      where: { key },
      create: { key, count: amount },
      update: { count: { increment: amount } },
      select: { count: true },
    })
    if (counter.count > limit) {
      // Roll back the denied usage; only successful operations count.
      await db.usageCounter.update({ where: { key }, data: { count: { decrement: amount } } }).catch(() => {})
      return { allowed: false, limit }
    }
    return { allowed: true, limit }
  } catch {
    return { allowed: true, limit }
  }
}
