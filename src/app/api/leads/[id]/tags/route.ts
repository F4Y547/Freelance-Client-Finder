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

const tagSchema = z.object({ tag: z.string().min(1).max(50) })

async function getTags(leadId: string): Promise<string[]> {
  const lead = await db.lead.findUnique({ where: { id: leadId } })
  if (!lead) return []
  try { return JSON.parse(lead.tags || "[]") } catch { return [] }
}

/**
 * Read-modify-write the tags JSON with an optimistic guard: the write only
 * lands if the row still has the updatedAt we read, so two concurrent adds
 * cannot silently drop each other's tag. Retries a few times on conflict.
 */
async function mutateTags(
  leadId: string,
  mutate: (tags: string[]) => string[]
): Promise<string[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const lead = await db.lead.findUnique({
      where: { id: leadId },
      select: { tags: true, updatedAt: true },
    })
    if (!lead) return null

    let tags: string[]
    try { tags = JSON.parse(lead.tags || "[]") } catch { tags = [] }
    const next = mutate(tags)

    const res = await db.lead.updateMany({
      where: { id: leadId, updatedAt: lead.updatedAt },
      data: { tags: JSON.stringify(next) },
    })
    if (res.count === 1) return next
  }
  // Persistent contention: tell the caller rather than overwriting blind.
  return null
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
  const tags = await getTags(id)
  return NextResponse.json({ tags })
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const lead = await db.lead.findUnique({ where: { id } })
  if (!lead || lead.userId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const body = await req.json()
    const { tag } = tagSchema.parse(body)
    const tags = await mutateTags(id, (current) =>
      current.includes(tag) ? current : [...current, tag]
    )
    if (tags === null) {
      return NextResponse.json({ error: "Tags were updated concurrently, try again" }, { status: 409 })
    }
    return NextResponse.json({ tags })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const lead = await db.lead.findUnique({ where: { id } })
  if (!lead || lead.userId !== userId) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const body = await req.json()
    const { tag } = tagSchema.parse(body)
    const tags = await mutateTags(id, (current) => current.filter((t) => t !== tag))
    if (tags === null) {
      return NextResponse.json({ error: "Tags were updated concurrently, try again" }, { status: 409 })
    }
    return NextResponse.json({ tags })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
