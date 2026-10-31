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

const FACTOR_LABELS: Record<string, { label: string; max: number; description: string }> = {
  serviceRelevance: {
    label: "Service Relevance",
    max: 30,
    description: "How well the business category and needs match your services",
  },
  businessNeedSignals: {
    label: "Business Need Signals",
    max: 20,
    description: "Evidence the business needs outside help",
  },
  contactability: {
    label: "Contactability",
    max: 15,
    description: "Whether you have a working way to reach them",
  },
  businessQuality: {
    label: "Business Quality",
    max: 10,
    description: "Based on rating and review count",
  },
  locationFit: {
    label: "Location Fit",
    max: 10,
    description: "How close the business is to your target area",
  },
  websiteSignals: {
    label: "Website Signals",
    max: 10,
    description: "Opportunity from a missing or weak website",
  },
  dataFreshness: {
    label: "Data Freshness",
    max: 5,
    description: "How recently this data was collected",
  },
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const lead = await db.lead.findUnique({
    where: { id },
    include: { opportunity: true, business: { include: { category: true } } },
  })

  if (!lead || lead.userId !== userId) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 })
  }

  if (!lead.opportunity) {
    return NextResponse.json({ error: "No scoring data available" }, { status: 404 })
  }

  let breakdown: Record<string, number> = {}
  try {
    breakdown = JSON.parse(lead.opportunity.scoreBreakdown || "{}")
  } catch {}

  const factors = Object.entries(FACTOR_LABELS).map(([key, meta]) => ({
    key,
    label: meta.label,
    score: breakdown[key] || 0,
    max: meta.max,
    percentage: Math.round(((breakdown[key] || 0) / meta.max) * 100),
    description: meta.description,
  }))

  const tips: string[] = []
  if (lead.business?.website) {
    tips.push("This business already has a website — lead with redesign, SEO or conversion work")
  } else {
    tips.push("No website found — a build or redesign offer may land well")
  }
  if (!lead.business?.email) {
    tips.push("No email found — try finding contact details on their website or social profiles")
  }
  if ((breakdown.serviceRelevance || 0) < 15) {
    tips.push("Weak service match — tailor your pitch to what this business actually needs")
  }
  if ((breakdown.locationFit || 0) === 0) {
    tips.push("Outside your target area — confirm it is worth pursuing before you invest time")
  }
  if ((breakdown.businessQuality || 0) < 5) {
    tips.push("Low rating or few reviews — may be a newer business open to change")
  }
  if ((breakdown.contactability || 0) < 8) {
    tips.push("Hard to reach — check for a contact form or direct line before following up")
  }

  return NextResponse.json({
    score: lead.opportunity.score,
    factors,
    tips,
    recommendedService: lead.opportunity.recommendedService,
    suggestedPitch: lead.opportunity.suggestedPitch,
  })
}
