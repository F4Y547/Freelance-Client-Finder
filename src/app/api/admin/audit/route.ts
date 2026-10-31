import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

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

function parseDetails(value: string | null): Record<string, unknown> | null {
  if (!value) return null
  try {
    const parsed = JSON.parse(value)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return { value: parsed }
  } catch {
    return { raw: value }
  }
}

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  // Floor both values: Prisma rejects fractional skip/take, so ?page=1.01
  // must not surface as a 500.
  const page = Math.max(1, Math.floor(Number(searchParams.get("page")) || 1))
  const limit = Math.min(200, Math.max(1, Math.floor(Number(searchParams.get("limit")) || 50)))
  const skip = (page - 1) * limit

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    db.auditLog.count({ where: { userId } }),
  ])

  return NextResponse.json({
    logs: logs.map((l) => ({
      ...l,
      details: parseDetails(l.details),
    })),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  })
}
