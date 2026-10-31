import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

async function getAdminUser() {
  const cookieStore = await cookies()
  const token = cookieStore.get("token")?.value
  if (!token) return null
  try {
    const uid = await resolveUserIdFromToken(token)
    if (!uid) return null
    const user = await db.user.findUnique({ where: { id: uid } })
    if (!user || user.role !== "ADMIN") return null
    return user
  } catch {
    return null
  }
}

export async function GET() {
  const admin = await getAdminUser()
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 })

  const [
    totalUsers,
    activeUsers,
    totalLeads,
    totalCampaigns,
    totalOutreach,
    totalBusinesses,
    recentUsers,
    leadsByStatus,
    outreachByStatus,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { updatedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
    db.lead.count(),
    db.campaign.count(),
    db.outreach.count(),
    db.business.count(),
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true },
    }),
    db.lead.groupBy({ by: ["status"], _count: true }),
    db.outreach.groupBy({ by: ["status"], _count: true }),
  ])

  const [wonLeads, wonRevenue] = await Promise.all([
    db.lead.count({ where: { status: "WON" } }),
    db.lead.aggregate({ where: { status: "WON" }, _sum: { revenue: true } }),
  ])

  return NextResponse.json({
    stats: {
      totalUsers,
      activeUsers,
      totalLeads,
      totalCampaigns,
      totalOutreach,
      totalBusinesses,
      wonLeads,
      revenue: wonRevenue._sum.revenue !== null ? Number(wonRevenue._sum.revenue) : 0,
    },
    recentUsers,
    leadsByStatus: leadsByStatus.map((s) => ({ status: s.status, count: s._count })),
    outreachByStatus: outreachByStatus.map((s) => ({ status: s.status, count: s._count })),
  })
}
