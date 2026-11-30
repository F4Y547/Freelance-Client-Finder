import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { generateOutreach } from "@/lib/ai"
import { captureRouteError } from "@/lib/sentry"
import { consumeDailyQuota } from "@/lib/quota"

const generateSchema = z.object({
  leadId: z.string(),
  tone: z.enum(["professional", "friendly", "casual"]).default("professional"),
  language: z.string().max(50).optional(),
})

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

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const { leadId, tone, language } = generateSchema.parse(body)

    const lead = await db.lead.findUnique({
      where: { id: leadId },
      include: {
        business: { include: { category: true } },
        opportunity: true,
      },
    })
    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 })
    }

    if (lead.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const profile = await db.freelancerProfile.findUnique({
      where: { userId },
      include: {
        skills: { include: { skill: true } },
        services: { include: { service: true } },
      },
    })

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 })
    }

    const campaign = lead.campaignId
      ? await db.campaign.findUnique({
          where: { id: lead.campaignId },
          select: { outreachLanguage: true },
        })
      : null
    const resolvedLanguage =
      language || (typeof campaign?.outreachLanguage === "string" ? campaign.outreachLanguage : null) || "english"

    // Guard against a double-click or client retry creating duplicate drafts —
    // checked before generation so a configured AI provider is never paid twice.
    const existingDraft = await db.outreach.findFirst({
      where: { leadId, status: "DRAFT" },
      orderBy: { createdAt: "desc" },
    })
    if (existingDraft) {
      return NextResponse.json({ outreach: existingDraft, existing: true })
    }

    const quota = await consumeDailyQuota(userId, "ai")
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily AI draft limit reached (${quota.limit}). Upgrade your plan or use templates.` },
        { status: 429 }
      )
    }

    const outreach = await generateOutreach({
      businessName: lead.business.name,
      businessCategory: lead.business.category?.name || null,
      businessCity: lead.business.city,
      businessWebsite: lead.business.website,
      recommendedService: lead.opportunity?.recommendedService || profile.services[0]?.service.name || "Web Development",
      freelancerName: profile.displayName || "Freelancer",
      freelancerHeadline: profile.headline || null,
      freelancerSkills: profile.skills.map((s) => s.skill.name),
      freelancerPortfolioUrl: null,
      evidence: lead.opportunity?.evidence ? JSON.parse(lead.opportunity.evidence) : [],
      suggestedPitch: lead.opportunity?.suggestedPitch || null,
      tone,
      language: resolvedLanguage,
    })

    const emailAccount = await db.emailAccount.findFirst({
      where: { userId, isActive: true },
    })

    const savedOutreach = await db.outreach.create({
      data: {
        leadId,
        emailAccountId: emailAccount?.id,
        subject: outreach.subject,
        body: outreach.body,
        language: resolvedLanguage,
        status: "DRAFT",
      },
    })

    return NextResponse.json({
      outreach: savedOutreach,
      claims: outreach.claims,
      language: outreach.language,
      source: outreach.source,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
