import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { applyOutreachEvent } from "@/lib/email"
import { parseJsonSafe } from "@/lib/format"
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

const eventSchema = z.object({
  type: z.enum(["DELIVERED", "BOUNCED", "OPENED", "CLICKED", "REPLIED"]),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const outreach = await db.outreach.findUnique({
    where: { id },
    include: { lead: { include: { business: true } } },
  })

  if (!outreach || outreach.lead.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const events = await db.outreachEvent.findMany({
    where: { outreachId: id },
    orderBy: { createdAt: "desc" },
  })

  return NextResponse.json({
    events: events.map((e) => ({
      ...e,
      metadata: parseJsonSafe(e.metadata),
    })),
  })
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const outreach = await db.outreach.findUnique({
    where: { id },
    include: { lead: { include: { business: true } } },
  })

  if (!outreach || outreach.lead.userId !== userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  // Delivery events only make sense for an outreach that actually went out;
  // a DRAFT has no recipient and no provider could report on it.
  if (outreach.status === "DRAFT") {
    return NextResponse.json(
      { error: "This outreach has not been sent yet" },
      { status: 409 }
    )
  }

  try {
    const body = await req.json()
    const data = eventSchema.parse(body)

    // Record the event and apply its side effects together, so a failure
    // cannot leave an event row implying a transition that never happened.
    const { event } = await db.$transaction(async (tx) => {
      const created = await tx.outreachEvent.create({
        data: {
          outreachId: id,
          type: data.type,
          metadata: data.metadata ? JSON.stringify(data.metadata) : undefined,
        },
      })

      await applyOutreachEvent(
        data.type,
        {
          outreachId: id,
          leadId: outreach.leadId,
          leadUserId: outreach.lead.userId,
          leadStatus: outreach.lead.status,
          recipientEmail: outreach.lead.business?.email ?? null,
        },
        tx
      )

      return { event: created }
    })

    return NextResponse.json({ event }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
