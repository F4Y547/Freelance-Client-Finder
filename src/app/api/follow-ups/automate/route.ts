import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { enqueueJob } from "@/lib/redis"

async function getUserId() {
  const cookieStore = await cookies()
  const token = cookieStore.get("token")?.value
  if (!token) return null
  try {
    return resolveUserIdFromToken(token)
  } catch {
    return null
  }
}

export async function POST() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const now = new Date()

  // Bound the read, and only pull the columns the decision needs rather than
  // every outreach row (with subject and body) for each candidate lead.
  const AUTOMATE_LIMIT = 500
  const pendingFollowUps = await db.followUp.findMany({
    where: {
      status: "PENDING",
      scheduledAt: { lte: now },
      lead: { userId },
    },
    select: {
      id: true,
      outreachId: true,
      lead: {
        select: {
          outreach: { select: { id: true, repliedAt: true, sentAt: true } },
        },
      },
    },
    take: AUTOMATE_LIMIT,
  })

  const cancelIds: string[] = []
  let skipped = 0
  let ready = 0
  let notSent = 0

  for (const followUp of pendingFollowUps) {
    const hasReplied = followUp.lead.outreach.some((o) => o.repliedAt !== null)
    // A follow-up on outreach that was never sent (or was only simulated) is
    // not a reminder to anyone. Counting it as "ready" would overstate the
    // queue, and cancelling it would silently drop a real pending reminder.
    const wasSent = followUp.outreachId
      ? followUp.lead.outreach.some((o) => o.id === followUp.outreachId && o.sentAt !== null)
      : followUp.lead.outreach.some((o) => o.sentAt !== null)

    if (hasReplied) {
      cancelIds.push(followUp.id)
      skipped++
    } else if (!wasSent) {
      notSent++
    } else {
      ready++
    }
  }

  if (cancelIds.length > 0) {
    // One statement instead of N round-trips, so a partial failure cannot
    // leave some follow-ups cancelled and some pending.
    await db.followUp.updateMany({
      where: { id: { in: cancelIds } },
      data: { status: "CANCELLED" },
    })
  }

  const queued = await enqueueJob({
    type: "follow-ups:process",
    payload: { userId },
    createdAt: new Date().toISOString(),
  })

  return NextResponse.json({
    queued,
    total: pendingFollowUps.length,
    ready,
    skipped,
    notSent,
    capped: pendingFollowUps.length === AUTOMATE_LIMIT,
    message: `${ready} follow-ups ready to send, ${skipped} skipped (already replied), ${notSent} not sent yet`,
  })
}
