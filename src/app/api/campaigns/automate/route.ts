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

const DAY_MS = 24 * 60 * 60 * 1000

export async function POST() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const now = new Date()

  // startDate/endDate are stored as UTC midnight of a calendar date the user
  // picked, so they are compared as instants: a campaign starts at that
  // instant and finishes once the whole of its end day has elapsed.
  const campaigns = await db.campaign.findMany({
    where: { userId, status: { in: ["DRAFT", "ACTIVE"] } },
  })

  let activated = 0
  let completed = 0

  for (const campaign of campaigns) {
    // Read the current status, not the value fetched before the loop, so one
    // campaign cannot be activated and then immediately re-evaluated as
    // ACTIVE in the same run.
    const current = await db.campaign.findUnique({
      where: { id: campaign.id },
      select: { status: true },
    })
    const status = current?.status ?? campaign.status
    // A campaign is finished only after the end day is fully over, so a run on
    // the end date itself does not complete it a day early.
    const endPassed = campaign.endDate
      ? new Date(campaign.endDate).getTime() + DAY_MS <= now.getTime()
      : false
    const startReached = campaign.startDate
      ? new Date(campaign.startDate) <= now
      : false

    if (status === "ACTIVE" && endPassed) {
      // A campaign past its end date is finished, not merely paused.
      await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED" } })
      completed++
      continue
    }

    if (status === "DRAFT" && startReached) {
      if (endPassed) {
        await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED" } })
        completed++
      } else {
        await db.campaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } })
        activated++
      }
    }
  }

  const queued = await enqueueJob({
    type: "campaign:recurring",
    payload: { userId },
    createdAt: new Date().toISOString(),
  })

  return NextResponse.json({
    queued,
    activated,
    completed,
    message: `Activated ${activated} campaigns, completed ${completed} campaigns`,
  })
}
