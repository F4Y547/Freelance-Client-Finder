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
  if (!lead || lead.userId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ notes: lead.notes || "" })
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const lead = await db.lead.findUnique({ where: { id } })
  if (!lead || lead.userId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 })
  // A malformed body (or literal `null`) must be a 400, not an unhandled 500.
  let body: { notes?: unknown } | null = null
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  if (typeof body?.notes !== "string") return NextResponse.json({ error: "Notes must be a string" }, { status: 400 })
  if (body.notes.length > 20_000) return NextResponse.json({ error: "Note is too long" }, { status: 400 })
  const timestamp = new Date().toISOString()
  const entry = `[${timestamp}] ${body.notes}`
  const existing = lead.notes || ""
  const updated = existing ? `${existing}\n\n${entry}` : entry
  await db.lead.update({ where: { id }, data: { notes: updated } })
  return NextResponse.json({ notes: updated })
}
