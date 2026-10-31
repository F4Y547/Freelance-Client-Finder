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

import { escapeCsvValue } from "@/lib/format"

function escapeCsv(value: unknown): string {
  return escapeCsvValue(value)
}

function toCsvRow(values: unknown[]): string {
  return values.map(escapeCsv).join(",")
}

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const type = searchParams.get("type") || "leads"

  // Bound every export so a large account cannot build a response that OOMs
  // the server, and collect rows in an array instead of O(n^2) concatenation.
  const EXPORT_LIMIT = 10_000
  const rows: string[] = []
  let filename = ""
  let truncated = false

  if (type === "leads") {
    filename = "leads.csv"
    const leads = await db.lead.findMany({
      where: { userId },
      include: { business: { include: { category: true } }, opportunity: true },
      orderBy: { createdAt: "desc" },
      take: EXPORT_LIMIT + 1,
    })
    truncated = leads.length > EXPORT_LIMIT
    rows.push(toCsvRow(["Business Name", "Category", "Status", "Score", "Revenue", "Saved At", "Contacted At", "Archived"]))
    for (const lead of leads.slice(0, EXPORT_LIMIT)) {
      rows.push(toCsvRow([
        lead.business?.name,
        lead.business?.category?.name,
        lead.status,
        (lead.opportunity as Record<string, unknown>)?.score ?? "",
        lead.revenue,
        lead.savedAt,
        lead.contactedAt,
        lead.archived,
      ]))
    }
  } else if (type === "outreach") {
    filename = "outreach.csv"
    const outreach = await db.outreach.findMany({
      where: { lead: { userId } },
      include: { template: true },
      orderBy: { createdAt: "desc" },
      take: EXPORT_LIMIT + 1,
    })
    truncated = outreach.length > EXPORT_LIMIT
    rows.push(toCsvRow(["Subject", "Status", "Template", "Sent At", "Created At"]))
    for (const o of outreach.slice(0, EXPORT_LIMIT)) {
      rows.push(toCsvRow([o.subject, o.status, o.template?.name, o.sentAt, o.createdAt]))
    }
  } else if (type === "campaigns") {
    filename = "campaigns.csv"
    const campaigns = await db.campaign.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: EXPORT_LIMIT + 1,
    })
    truncated = campaigns.length > EXPORT_LIMIT
    rows.push(toCsvRow(["Name", "Status", "Service", "Threshold", "Created At"]))
    for (const c of campaigns.slice(0, EXPORT_LIMIT)) {
      rows.push(toCsvRow([c.name, c.status, c.serviceId, c.opportunityThreshold, c.createdAt]))
    }
  } else {
    return NextResponse.json({ error: "Invalid export type" }, { status: 400 })
  }

  if (truncated) {
    rows.push(`# Truncated to the first ${EXPORT_LIMIT} rows. Narrow the filter and export again.`)
  }

  const csv = rows.join("\n") + "\n"

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Export-Truncated": truncated ? "true" : "false",
    },
  })
}
