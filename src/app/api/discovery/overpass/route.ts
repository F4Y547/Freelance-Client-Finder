import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { consumeDailyQuota } from "@/lib/quota"
import { discoverOverpassBusinesses } from "@/lib/discovery/overpass"
import { captureRouteError } from "@/lib/sentry"

const schema = z.object({
  location: z.string().min(1).max(200),
  radiusKm: z.number().min(1).max(50).default(10),
  categories: z.array(z.string().max(60)).max(8).optional(),
  limit: z.number().int().min(1).max(100).default(50),
})

export async function POST(req: Request) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const input = schema.parse(await req.json())
    const quota = await consumeDailyQuota(userId, "search")
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily discovery limit reached (${quota.limit}). Upgrade your plan for more.` },
        { status: 429 }
      )
    }
    const result = await discoverOverpassBusinesses(input)
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    await db.auditLog.create({
      data: {
        userId,
        action: "discovery.overpass",
        resource: "business",
        details: JSON.stringify({ ...result, location: input.location }),
      },
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
