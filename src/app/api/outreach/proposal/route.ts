import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { generateProposal } from "@/lib/ai"
import { consumeDailyQuota } from "@/lib/quota"
import { captureRouteError } from "@/lib/sentry"

const schema = z.object({ leadId: z.string() })

export async function POST(req: Request) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const { leadId } = schema.parse(await req.json())
    const lead = await db.lead.findUnique({
      where: { id: leadId },
      include: { business: { include: { category: true } }, opportunity: true },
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
    const proposal = await generateProposal({
      businessName: lead.business.name,
      category: lead.business.category?.name ?? null,
      city: lead.business.city,
      service: lead.opportunity?.recommendedService || profile.services[0]?.service.name || "consulting",
      freelancerName: profile.displayName || "Freelancer",
      freelancerHeadline: profile.headline,
      evidence,
      score: lead.opportunity?.score ?? 0,
    })

    const body = [
      proposal.summary,
      "",
      "Scope:",
      ...proposal.scope.map((item) => `- ${item}`),
      "",
      "Next steps:",
      ...proposal.nextSteps.map((item) => `- ${item}`),
    ].join("\n")

    const outreach = await db.outreach.create({
      data: {
        leadId,
        subject: proposal.title,
        body,
        status: "DRAFT",
      },
    })
    await db.outreachEvent.create({
      data: {
        outreachId: outreach.id,
        type: "PROPOSAL_GENERATED",
        metadata: JSON.stringify({ source: proposal.source, evidenceCount: evidence.length }),
      },
    })

    return NextResponse.json({ outreach, source: proposal.source })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
