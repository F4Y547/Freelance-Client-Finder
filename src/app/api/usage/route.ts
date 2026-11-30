import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { usageLimitsFor, type QuotaAction } from "@/lib/quota"

export async function GET() {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true, settings: true } })
  const limits = usageLimitsFor(user?.plan ?? "FREE")
  let timezone = "UTC"
  let customSendLimit: number | undefined
  try {
    const settings = JSON.parse(user?.settings || "{}") as { timezone?: string; dailySendLimit?: number }
    timezone = settings.timezone || "UTC"
    if (typeof settings.dailySendLimit === "number") customSendLimit = settings.dailySendLimit
  } catch {}
  if (customSendLimit) limits.send = Math.min(limits.send, customSendLimit)

  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date())
  const counters = await db.usageCounter.findMany({
    where: { key: { startsWith: `${userId}:` } },
    select: { key: true, count: true },
  })
  const used: Record<QuotaAction, number> = { search: 0, lead: 0, ai: 0, send: 0 }
  for (const row of counters) {
    const match = row.key.match(/^[^\n]+:(search|lead|ai|send):(.+)$/)
    if (match && match[2] === day) used[match[1] as QuotaAction] += row.count
  }

  return NextResponse.json({ plan: user?.plan ?? "FREE", day, limits, used })
}
