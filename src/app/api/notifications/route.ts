import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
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

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Floor the value: Prisma rejects non-integer `take`, so ?limit=1.5 must not
  // surface as a 500.
  const limit = Math.min(100, Math.max(1, Math.floor(Number(new URL(req.url).searchParams.get("limit")) || 50)))

  const notifications = await db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  })

  const unreadCount = await db.notification.count({
    where: { userId, read: false },
  })

  return NextResponse.json({ notifications, unreadCount })
}

export async function PATCH(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()

    // Strict checks: the string "false" is truthy in JS and would otherwise
    // mark every notification read, and a non-string id reaches Prisma as a
    // validation error.
    if (body.markAllRead === true) {
      await db.notification.updateMany({
        where: { userId, read: false },
        data: { read: true },
      })
      return NextResponse.json({ success: true })
    }

    if (typeof body.id === "string" && body.id) {
      const result = await db.notification.updateMany({
        where: { id: body.id, userId },
        data: { read: true },
      })
      if (result.count === 0) {
        return NextResponse.json({ error: "Notification not found" }, { status: 404 })
      }
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  } catch (error) {
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
