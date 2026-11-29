import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { LEAD_STATUSES } from "@/lib/constants"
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

const updateLeadSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  archived: z.boolean().optional(),
  revenue: z.number().nullable().optional(),
  statusReason: z.string().optional(),
  consentStatus: z.enum(["UNKNOWN", "OPTED_IN", "OPTED_OUT"]).optional(),
  consentSource: z.string().trim().max(200).optional(),
})

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      business: { include: { category: true } },
      opportunity: true,
      outreach: true,
      followUps: true,
      tasks: true,
    },
  })

  if (!lead || lead.userId !== userId) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 })
  }

  return NextResponse.json({ lead })
}

export async function PATCH(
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

  try {
    const body = await req.json()
    const data = updateLeadSchema.parse(body)

    const updateData: Record<string, unknown> = {}
    if (data.status) {
      updateData.status = data.status
      if (data.status === "CONTACTED") updateData.contactedAt = new Date()
      if (data.status === "REPLIED") updateData.repliedAt = new Date()
    }
    if (data.notes !== undefined) updateData.notes = data.notes
    if (data.tags) updateData.tags = JSON.stringify(data.tags)
    if (data.archived !== undefined) updateData.archived = data.archived
    if (data.revenue !== undefined) updateData.revenue = data.revenue
    if (data.consentStatus) {
      updateData.consentStatus = data.consentStatus
      updateData.consentAt = new Date()
      updateData.consentSource = data.consentSource ?? "manual"
    }

    const updated = await db.$transaction(async (tx) => {
      if (data.consentStatus === "OPTED_OUT") {
        const business = await tx.business.findUnique({
          where: { id: lead.businessId },
          select: { email: true },
        })
        if (business?.email) {
          const email = business.email.toLowerCase()
          await tx.suppressionList.upsert({
            where: { userId_email: { userId, email } },
            create: { userId, email, reason: "Recipient opted out", source: "consent" },
            update: {},
          })
        }
      }
      if (data.status && data.status !== lead.status) {
        await tx.leadStatusHistory.create({
          data: {
            leadId: id,
            fromStatus: lead.status,
            toStatus: data.status,
            reason: data.statusReason || undefined,
          },
        })
      }

      return tx.lead.update({
        where: { id },
        data: updateData,
      })
    })

    return NextResponse.json({ lead: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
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
  if (!lead || lead.userId !== userId) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 })
  }

  await db.lead.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
