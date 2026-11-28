import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { Prisma } from "@prisma/client"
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

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Aggregate in the database instead of loading every outreach row per
  // template: the old include pulled an unbounded relation into memory and
  // bound one SQL parameter per sent outreach (SQLite caps bind variables).
  const templates = await db.emailTemplate.findMany({
    where: { userId },
    select: { id: true, name: true, type: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  })

  if (templates.length === 0) {
    return NextResponse.json({ analytics: [] })
  }

  const templateIds = templates.map((t) => t.id)

  const [sentGroups, repliedGroups, openedGroups] = await Promise.all([
    db.outreach.groupBy({
      by: ["templateId"],
      where: { templateId: { in: templateIds }, status: "SENT" },
      _count: { _all: true },
    }),
    db.outreach.groupBy({
      by: ["templateId"],
      where: { templateId: { in: templateIds }, status: "SENT", repliedAt: { not: null } },
      _count: { _all: true },
    }),
    db.$queryRaw<{ templateId: string; n: bigint }[]>`
      SELECT o."templateId" AS "templateId", COUNT(DISTINCT e."outreachId") AS n
      FROM "OutreachEvent" e
      JOIN "Outreach" o ON o."id" = e."outreachId"
      JOIN "Lead" l ON l."id" = o."leadId"
      WHERE e."type" = 'OPENED' AND o."status" = 'SENT' AND l."userId" = ${userId}
        AND o."templateId" IN (${Prisma.join(templateIds)})
      GROUP BY o."templateId"
    `,
  ])

  const sentMap = new Map(sentGroups.map((g) => [g.templateId, g._count._all]))
  const repliedMap = new Map(repliedGroups.map((g) => [g.templateId, g._count._all]))
  const openedMap = new Map(openedGroups.map((g) => [g.templateId, Number(g.n ?? 0)]))

  const analytics = templates.map((template) => {
    const sent = sentMap.get(template.id) ?? 0
    const replied = repliedMap.get(template.id) ?? 0
    const opened = openedMap.get(template.id) ?? 0

    const rate = (numerator: number) =>
      sent > 0 ? Math.min(100, Math.round((numerator / sent) * 1000) / 10) : 0

    return {
      id: template.id,
      name: template.name,
      type: template.type,
      totalSent: sent,
      totalReplied: replied,
      replyRate: rate(replied),
      totalOpened: opened,
      openRate: rate(opened),
    }
  })

  return NextResponse.json({ analytics })
}
