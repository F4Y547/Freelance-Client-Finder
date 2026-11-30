import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { captureRouteError } from "@/lib/sentry"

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

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

const isValidTimezone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value })
    return true
  } catch {
    return false
  }
}

const settingsSchema = z.object({
  followUpDelays: z
    .array(z.number().int().min(1).max(365))
    .max(30)
    .optional(),
  dailySendLimit: z.number().int().min(1).max(500).optional(),
  enableAutoFollowUp: z.boolean().optional(),
  sendingStartTime: z.string().regex(HHMM, "Use HH:MM (24-hour) format").optional(),
  sendingEndTime: z.string().regex(HHMM, "Use HH:MM (24-hour) format").optional(),
  timezone: z
    .string()
    .refine(isValidTimezone, "Unknown timezone")
    .optional(),
  notificationPrefs: z.record(z.string(), z.boolean()).optional(),
})

const DEFAULT_SETTINGS = {
  followUpDelays: [3, 7, 14],
  dailySendLimit: 50,
  enableAutoFollowUp: true,
  sendingStartTime: "09:00",
  sendingEndTime: "17:00",
  timezone: "UTC",
  notificationPrefs: {
    NEW_LEAD: true,
    SEARCH_COMPLETED: true,
    DRAFT_READY: true,
    REPLY_DETECTED: true,
    FOLLOW_UP_DUE: true,
  },
}

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const user = await db.user.findUnique({ where: { id: userId } })
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })

  let settings = DEFAULT_SETTINGS
  if (user.settings) {
    try {
      settings = { ...DEFAULT_SETTINGS, ...JSON.parse(user.settings) }
    } catch {}
  }

  return NextResponse.json({ settings })
}

export async function PATCH(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = settingsSchema.parse(body)

    // Optimistic merge: only write if the row still carries the updatedAt we
    // read, so two sections saved at once cannot overwrite each other.
    for (let attempt = 0; attempt < 3; attempt++) {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { settings: true, updatedAt: true },
      })
      if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 })

      let current = DEFAULT_SETTINGS
      if (user.settings) {
        try {
          current = { ...DEFAULT_SETTINGS, ...JSON.parse(user.settings) }
        } catch {}
      }

      const updated = { ...current, ...data }

      const res = await db.user.updateMany({
        where: { id: userId, updatedAt: user.updatedAt },
        data: { settings: JSON.stringify(updated) },
      })
      if (res.count === 1) {
        return NextResponse.json({ settings: updated })
      }
    }

    return NextResponse.json(
      { error: "Settings were updated concurrently, try again" },
      { status: 409 }
    )
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
