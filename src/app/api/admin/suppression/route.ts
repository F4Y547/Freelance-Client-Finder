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

const suppressionSchema = z.object({
  email: z.string().email(),
  reason: z.string().optional(),
  source: z.string().optional(),
})

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const suppressions = await db.suppressionList.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 500,
  })

  return NextResponse.json({ suppressions })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = suppressionSchema.parse(body)

    const existing = await db.suppressionList.findFirst({
      where: { userId, email: data.email.toLowerCase() },
    })

    if (existing) {
      return NextResponse.json({ error: "Email already suppressed" }, { status: 409 })
    }

    const suppression = await db.suppressionList.create({
      data: {
        userId,
        email: data.email.toLowerCase(),
        reason: data.reason,
        source: data.source,
      },
    })

    return NextResponse.json({ suppression }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    // Two concurrent adds can both pass the findFirst check; the loser hits
    // @@unique([userId, email]). Report it as the 409 it is, not a 500.
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "Email already suppressed" }, { status: 409 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}