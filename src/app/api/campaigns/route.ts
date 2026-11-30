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

// A <input type="date"> yields "YYYY-MM-DD". Parse it as UTC midnight so the
// comparison in campaigns/automate is not shifted by the server's timezone.
const dateField = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((value) => {
    if (value === null || value === undefined || value === "") return null
    if (value instanceof Date) return value
    const parsed = new Date(`${value}T00:00:00.000Z`)
    return Number.isNaN(parsed.getTime()) ? undefined : parsed
  })

const campaignSchema = z.object({
  name: z.string().min(1).max(100),
  serviceId: z.string().optional(),
  location: z.string().min(1),
  radius: z.number().min(1).max(500),
  categories: z.array(z.string()).optional(),
  opportunityThreshold: z.number().min(0).max(100).default(65),
  outreachLanguage: z.string().default("english"),
  startDate: dateField,
  endDate: dateField,
  recurringInterval: z.enum(["NONE", "DAILY", "WEEKLY", "MONTHLY"]).default("NONE"),
})

import { parseStringArray } from "@/lib/format"

function parseCategories(value: unknown): string[] {
  return parseStringArray(value)
}

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (new URL(req.url).searchParams.get("summary") === "1") {
    const [total, active] = await Promise.all([
      db.campaign.count({ where: { userId } }),
      db.campaign.count({ where: { userId, status: "ACTIVE" } }),
    ])
    return NextResponse.json({ total, active })
  }

  const campaigns = await db.campaign.findMany({
    where: { userId },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      location: true,
      radius: true,
      categories: true,
      opportunityThreshold: true,
      startDate: true,
      endDate: true,
      recurringInterval: true,
      nextRunAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  })

  // Count per campaign in the DB rather than loading every lead row.
  const leadCounts = await db.lead.groupBy({
    by: ["campaignId", "status"],
    where: { userId, campaignId: { in: campaigns.map((c) => c.id) } },
    _count: { _all: true },
  })

  const countsByCampaign = new Map<string, { total: number; statuses: Record<string, number> }>()
  for (const row of leadCounts) {
    if (!row.campaignId) continue
    const entry = countsByCampaign.get(row.campaignId) ?? { total: 0, statuses: {} }
    entry.total += row._count._all
    entry.statuses[row.status] = row._count._all
    countsByCampaign.set(row.campaignId, entry)
  }

  return NextResponse.json({
    campaigns: campaigns.map((campaign) => {
      const counts = countsByCampaign.get(campaign.id)
      return {
        ...campaign,
        categories: parseCategories(campaign.categories),
        leadsByStatus: counts?.statuses ?? {},
        _count: { leads: counts?.total ?? 0 },
      }
    }),
  })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = campaignSchema.parse(body)

    const campaign = await db.campaign.create({
      data: {
        userId,
        ...data,
        categories: data.categories ? JSON.stringify(data.categories) : undefined,
      },
    })

    return NextResponse.json({ campaign }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
