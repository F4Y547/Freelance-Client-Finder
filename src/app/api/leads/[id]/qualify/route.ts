import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { qualifyLead } from "@/lib/ai"
import { consumeDailyQuota } from "@/lib/quota"
import { captureRouteError } from "@/lib/sentry"

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params

  try {
    const lead = await db.lead.findUnique({
      where: { id },
      include: {
        business: { include: { category: true } },
        opportunity: true,
      },
    })
    if (!lead || lead.userId !== userId) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 })
    }

    const profile = await db.freelancerProfile.findUnique({
      where: { userId },
      include: { skills: { include: { skill: true } }, services: { include: { service: true } } },
    })
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 })

    const quota = await consumeDailyQuota(userId, "ai")
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily AI limit reached (${quota.limit}). Upgrade your plan for more.` },
        { status: 429 }
      )
    }

    let evidence: string[] = []
    if (lead.opportunity?.evidence) {
      try { evidence = JSON.parse(lead.opportunity.evidence) as string[] } catch {}
    }
    const services = profile.services.map((s) => s.service.name)
    const qualification = await qualifyLead({
      businessName: lead.business.name,
      category: lead.business.category?.name ?? null,
      score: lead.opportunity?.score ?? 0,
      evidence,
      services,
      skills: profile.skills.map((s) => s.skill.name),
    })

    if (lead.opportunityId) {
      await db.opportunity.update({
        where: { id: lead.opportunityId },
        data: { aiQualification: JSON.stringify(qualification) },
      })
    }

    return NextResponse.json({ qualification })
  } catch (error) {
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
