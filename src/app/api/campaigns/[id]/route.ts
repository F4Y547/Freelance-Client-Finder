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

const campaignDateField = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return null
    if (value instanceof Date) return value
    const parsed = new Date(`${value}T00:00:00.000Z`)
    return Number.isNaN(parsed.getTime()) ? undefined : parsed
  })

const updateCampaignSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  radius: z.number().optional(),
  categories: z.array(z.string()).optional(),
  opportunityThreshold: z.number().min(0).max(100).optional(),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]).optional(),
  startDate: campaignDateField,
  endDate: campaignDateField,
  recurringInterval: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]).optional(),
  nextRunAt: z.union([z.string().datetime(), z.date()]).nullable().optional(),
})

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const campaign = await db.campaign.findUnique({
    where: { id },
    include: { service: true },
  })

  if (!campaign || campaign.userId !== userId) {
    return NextResponse.json({ error: "Campaign not found", }, { status: 404 })
  }

  // Stats come from aggregate queries; the embedded list is capped so a large
  // campaign cannot return every lead with nested business and opportunity.
  const CAMPAIGN_LEAD_LIMIT = 200
  const [campaignLeads, totalLeads, contacted, replied] = await Promise.all([
    db.lead.findMany({
      where: { campaignId: id, userId },
      include: {
        business: { include: { category: true } },
        opportunity: true,
      },
      orderBy: { createdAt: "desc" },
      take: CAMPAIGN_LEAD_LIMIT,
    }),
    db.lead.count({ where: { campaignId: id, userId } }),
    db.lead.count({ where: { campaignId: id, userId, status: { not: "DRAFT" } } }),
    db.lead.count({
      where: { campaignId: id, userId, status: { in: ["REPLIED", "INTERESTED", "MEETING", "WON"] } },
    }),
  ])

  return NextResponse.json({
    campaign: {
      ...campaign,
      leads: campaignLeads,
      leadsTruncated: totalLeads > CAMPAIGN_LEAD_LIMIT,
      stats: {
        totalLeads,
        contacted,
        replied,
      },
    },
  })
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const campaign = await db.campaign.findUnique({ where: { id } })
  if (!campaign || campaign.userId !== userId) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  try {
    const body = await req.json()
    const data = updateCampaignSchema.parse(body)

    const updateData: Record<string, unknown> = {}
    if (data.name !== undefined) updateData.name = data.name
    if (data.description !== undefined) updateData.description = data.description
    if (data.location !== undefined) updateData.location = data.location
    if (data.radius !== undefined) updateData.radius = data.radius
    if (data.categories !== undefined) updateData.categories = JSON.stringify(data.categories)
    if (data.opportunityThreshold !== undefined) updateData.opportunityThreshold = data.opportunityThreshold
    if (data.status !== undefined) updateData.status = data.status
    if (data.recurringInterval !== undefined) updateData.recurringInterval = data.recurringInterval
    if (data.nextRunAt !== undefined) {
      updateData.nextRunAt = data.nextRunAt ? new Date(data.nextRunAt) : null
    }

    const updated = await db.campaign.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ campaign: updated })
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

  const campaign = await db.campaign.findUnique({ where: { id } })
  if (!campaign || campaign.userId !== userId) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  await db.campaign.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
