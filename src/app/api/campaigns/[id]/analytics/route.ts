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

  const campaign = await db.campaign.findUnique({ where: { id } })
  if (!campaign || campaign.userId !== userId) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
  }

  // Query by campaignId directly. Building an id list and expanding it into
  // `IN (...)` clauses hit SQLite's bound-parameter limit on large campaigns.
  const campaignScope = { campaignId: id, userId }
  const leadScope = { lead: { userId, campaignId: id } }

  const [totalLeads, contactedLeads, wonLeads, totalOutreach, sentOutreach, repliedOutreach, revenueResult] =
    await Promise.all([
      db.lead.count({ where: campaignScope }),
      // Funnel membership, matching campaigns/[id] and the main analytics:
      // a won lead was certainly contacted, so an exact-match count would
      // report Won 5 / Contacted 0 for the same campaign.
      db.lead.count({
        where: { ...campaignScope, status: { in: ["CONTACTED", "REPLIED", "INTERESTED", "MEETING", "PROPOSAL", "WON"] } },
      }),
      db.lead.count({ where: { ...campaignScope, status: "WON" } }),
      db.outreach.count({ where: leadScope }),
      db.outreach.count({ where: { ...leadScope, status: "SENT" } }),
      db.outreach.count({ where: { ...leadScope, repliedAt: { not: null } } }),
      db.lead.aggregate({ where: { ...campaignScope, status: "WON" }, _sum: { revenue: true } }),
    ])

  const conversionRate = totalLeads > 0 ? (wonLeads / totalLeads) * 100 : 0
  const responseRate = sentOutreach > 0 ? (repliedOutreach / sentOutreach) * 100 : 0
  const revenue = revenueResult._sum.revenue !== null ? Number(revenueResult._sum.revenue) : 0

  return NextResponse.json({
    totalLeads,
    contactedLeads,
    wonLeads,
    totalOutreach,
    sentOutreach,
    repliedOutreach,
    conversionRate: Math.round(conversionRate * 10) / 10,
    responseRate: Math.round(responseRate * 10) / 10,
    revenue,
  })
}
