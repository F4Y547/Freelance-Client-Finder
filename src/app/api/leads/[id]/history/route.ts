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

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const lead = await db.lead.findUnique({ where: { id } })
  if (!lead || lead.userId !== userId) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 })
  }

  const history = await db.leadStatusHistory.findMany({
    where: { leadId: id },
    orderBy: { createdAt: "desc" },
  })

  return NextResponse.json({ history })
}
