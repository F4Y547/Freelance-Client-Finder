import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { lastMonthKeys } from "@/lib/format"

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

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Status counts, top leads and service counts are all aggregate queries, so
  // the row count never depends on how many leads the user happens to have.
  const statusGroups = await db.lead.groupBy({
    by: ["status"],
    where: { userId },
    _count: { _all: true },
  })
  const leadsByStatus = Object.fromEntries(
    statusGroups.map((g) => [g.status, g._count._all])
  )

  const [totalLeads, totalSent, avgScoreAgg, wonRevenueRow, topLeadsRaw, topServicesRaw, responded] =
    await Promise.all([
      db.lead.count({ where: { userId } }),
      db.outreach.count({ where: { lead: { userId }, sentAt: { not: null } } }),
      db.opportunity.aggregate({
        where: { business: { leads: { some: { userId } } }, score: { not: null } },
        _avg: { score: true },
      }),
      db.lead.aggregate({
        where: { userId, status: "WON" },
        _sum: { revenue: true },
      }),
      db.lead.findMany({
        where: { userId, opportunity: { score: { not: null } } },
        select: {
          id: true,
          status: true,
          business: { select: { name: true } },
          opportunity: { select: { score: true } },
        },
        orderBy: { opportunity: { score: "desc" } },
        take: 5,
      }),
      db.opportunity.groupBy({
        by: ["recommendedService"],
        where: { business: { leads: { some: { userId } } }, recommendedService: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { recommendedService: "desc" } },
        take: 5,
      }),
      db.outreach.count({ where: { lead: { userId }, sentAt: { not: null }, repliedAt: { not: null } } }),
    ])

  const outreachGroups = await db.outreach.groupBy({
    by: ["status"],
    where: { lead: { userId } },
    _count: { _all: true },
  })
  const outreachByStatus = Object.fromEntries(
    outreachGroups.map((g) => [g.status, g._count._all])
  )

  // Rates are computed from distinct outreaches, not event rows: one email
  // opened three times must not read as a 300% open rate.
  const eventRows = await db.$queryRaw<{ type: string; n: bigint }[]>`
    SELECT oe."type" AS type, COUNT(DISTINCT oe."outreachId") AS n
    FROM "OutreachEvent" oe
    INNER JOIN "Outreach" o ON o."id" = oe."outreachId"
    INNER JOIN "Lead" l ON l."id" = o."leadId"
    WHERE l."userId" = ${userId} AND o."sentAt" IS NOT NULL
    GROUP BY oe."type"
  `
  const eventMap = new Map(eventRows.map((e) => [e.type, Number(e.n)]))
  const wonCount = leadsByStatus.WON ?? 0
  const roundMoney = (value: number) => Math.round(value * 100) / 100
  const rate = (numerator: number, denominator: number) =>
    denominator > 0 ? Math.min(100, Math.round((numerator / denominator) * 100)) : 0
  const countIn = (statuses: string[]) =>
    statuses.reduce((sum, s) => sum + (leadsByStatus[s] ?? 0), 0)
  const qualified = countIn(["QUALIFIED", "CONTACTED", "REPLIED", "INTERESTED", "MEETING", "PROPOSAL", "WON"])
  const contacted = countIn(["CONTACTED", "REPLIED", "INTERESTED", "MEETING", "PROPOSAL", "WON"])
  const replies = countIn(["REPLIED", "INTERESTED", "MEETING", "PROPOSAL", "WON"])
  const interested = countIn(["INTERESTED", "MEETING", "PROPOSAL", "WON"])
  const meetings = countIn(["MEETING", "PROPOSAL", "WON"])
  const lostCount = leadsByStatus.LOST ?? 0
  const totalRevenue = roundMoney(wonRevenueRow._sum.revenue ?? 0)

  const opened = eventMap.get("OPENED") ?? 0
  const clicked = eventMap.get("CLICKED") ?? 0
  const bounced = eventMap.get("BOUNCED") ?? 0

  // Real average across the user's scored opportunities (this previously
  // read the single highest score due to a findFirst orderBy desc).
  const avgScore = avgScoreAgg._avg.score ?? 0
  const topLeads = topLeadsRaw.map((l) => ({
    id: l.id,
    business: l.business,
    status: l.status,
    score: l.opportunity?.score,
  }))

  const now = new Date()
  const monthKeys = lastMonthKeys(6, now)
  const firstMonthStart = new Date(`${monthKeys[0]}-01T00:00:00.000Z`)

  const monthlyRows = await db.$queryRaw<
    { month: string; leadCount: bigint; revenue: number | null }[]
  >`
    SELECT to_char(l."createdAt", 'YYYY-MM') AS month, COUNT(*) AS "leadCount", NULL::float8 AS revenue
    FROM "Lead" l
    WHERE l."userId" = ${userId} AND l."createdAt" >= ${firstMonthStart}
    GROUP BY to_char(l."createdAt", 'YYYY-MM')
  `
  const monthlyRevenueRows = await db.$queryRaw<
    { month: string; revenue: number | null }[]
  >`
    SELECT to_char(l."updatedAt", 'YYYY-MM') AS month, SUM(l."revenue")::float8 AS revenue
    FROM "Lead" l
    WHERE l."userId" = ${userId} AND l."status" = 'WON' AND l."revenue" IS NOT NULL
      AND l."updatedAt" >= ${firstMonthStart}
    GROUP BY to_char(l."updatedAt", 'YYYY-MM')
  `

  const leadCountByMonth = new Map(monthlyRows.map((r) => [r.month, Number(r.leadCount)]))
  const revenueByMonth = new Map(monthlyRevenueRows.map((r) => [r.month, r.revenue]))
  const monthlyLeads = monthKeys.map((month) => ({ month, count: leadCountByMonth.get(month) ?? 0 }))
  const monthlyRevenue = monthKeys.map((month) => ({
    month,
    total: roundMoney(revenueByMonth.get(month) ?? 0),
  }))

  const topServices = topServicesRaw
    .filter((s): s is typeof s & { recommendedService: string } => s.recommendedService != null)
    .map((s) => ({ name: s.recommendedService, count: s._count._all }))

  const conversionRate = totalLeads > 0 ? Math.round((wonCount / totalLeads) * 100) : 0

  return NextResponse.json({
    leadsFound: totalLeads,
    leadsQualified: qualified,
    leadsContacted: contacted,
    replies,
    interested,
    meetings,
    won: wonCount,
    lost: lostCount,
    leadsByStatus,
    outreachByStatus,
    monthlyLeads,
    monthlyRevenue,
    topServices,
    conversionRate,
    contactToReplyRate: contacted > 0 ? Math.round((replies / contacted) * 100) : 0,
    replyToMeetingRate: replies > 0 ? Math.round((meetings / replies) * 100) : 0,
    meetingToWonRate: meetings > 0 ? Math.round((wonCount / meetings) * 100) : 0,
    totalRevenue,
    openRate: rate(opened, totalSent),
    clickRate: rate(clicked, totalSent),
    bounceRate: rate(bounced, totalSent),
    responseRate: rate(responded, totalSent),
    avgScore: Math.round(avgScore * 100) / 100,
    topLeads,
  })
}
