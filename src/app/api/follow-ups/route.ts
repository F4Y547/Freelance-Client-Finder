import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { Prisma } from "@prisma/client"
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

const followUpSchema = z.object({
  leadId: z.string(),
  outreachId: z.string().optional(),
  scheduledAt: z.string().datetime(),
})

const updateFollowUpSchema = z.object({
  status: z.enum(["PENDING", "COMPLETED", "CANCELLED"]).optional(),
  completedAt: z.string().datetime().nullable().optional(),
  scheduledAt: z.string().datetime().optional(),
})

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const leadId = searchParams.get("leadId")

  // The caller asks for one lead; scope the query instead of shipping every
  // pending follow-up in the account and filtering on the client.
  if (leadId) {
    const lead = await db.lead.findUnique({ where: { id: leadId }, select: { id: true, userId: true } })
    if (!lead || lead.userId !== userId) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 })
    }
  }

  const followUps = await db.followUp.findMany({
    where: {
      lead: { userId },
      status: "PENDING",
      ...(leadId ? { leadId } : {}),
    },
    include: {
      lead: { include: { business: true } },
    },
    orderBy: { scheduledAt: "asc" },
    take: 200,
  })

  return NextResponse.json({ followUps, truncated: !leadId })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = followUpSchema.parse(body)

    const lead = await db.lead.findUnique({ where: { id: data.leadId } })
    if (!lead || lead.userId !== userId) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 })
    }

    if (data.outreachId) {
      const outreach = await db.outreach.findUnique({
        where: { id: data.outreachId },
        include: { lead: true },
      })
      if (!outreach || outreach.lead?.userId !== userId || outreach.leadId !== data.leadId) {
        return NextResponse.json({ error: "Outreach not found" }, { status: 404 })
      }
    }

    // The unique index on (leadId, scheduledAt) is the real guard; a
    // double-click that wins the race twice must not create two rows that the
    // automation would then treat as two separate reminders.
    let followUp
    try {
      followUp = await db.followUp.create({
        data: {
          leadId: data.leadId,
          outreachId: data.outreachId,
          scheduledAt: new Date(data.scheduledAt),
        },
      })
    } catch (createError) {
      if (createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002") {
        const existing = await db.followUp.findFirst({
          where: { leadId: data.leadId, scheduledAt: new Date(data.scheduledAt) },
        })
        if (existing) return NextResponse.json({ followUp: existing, existing: true }, { status: 201 })
      }
      throw createError
    }

    return NextResponse.json({ followUp }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id")
  if (!id) return NextResponse.json({ error: "Missing follow-up id" }, { status: 400 })

  try {
    const body = await req.json()
    const data = updateFollowUpSchema.parse(body)

    const followUp = await db.followUp.findUnique({ where: { id }, include: { lead: true } })
    if (!followUp || followUp.lead.userId !== userId) {
      return NextResponse.json({ error: "Follow-up not found" }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {}
    if (data.status) updateData.status = data.status
    if (data.scheduledAt) updateData.scheduledAt = new Date(data.scheduledAt)

    // Keep status and completedAt consistent no matter what the client sends.
    if (data.completedAt !== undefined) {
      updateData.completedAt = data.completedAt ? new Date(data.completedAt) : null
    } else if (data.status === "COMPLETED") {
      updateData.completedAt = new Date()
    } else if (data.status) {
      updateData.completedAt = null
    }

    const updated = await db.followUp.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ followUp: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id")
  if (!id) return NextResponse.json({ error: "Missing follow-up id" }, { status: 400 })

  const followUp = await db.followUp.findUnique({ where: { id }, include: { lead: true } })
  if (!followUp || followUp.lead.userId !== userId) {
    return NextResponse.json({ error: "Follow-up not found" }, { status: 404 })
  }

  await db.followUp.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
