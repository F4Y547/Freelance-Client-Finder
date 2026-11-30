import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { createNotification } from "@/lib/notify"
import { calculateOpportunityScore } from "@/lib/scoring"
import { toNumberOrNull } from "@/lib/format"
import { captureRouteError } from "@/lib/sentry"
import { visibleBusinessFilter } from "@/lib/business-visibility"
import { consumeDailyQuota } from "@/lib/quota"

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

const createLeadSchema = z.object({
  businessId: z.string(),
  campaignId: z.string().optional(),
  notes: z.string().optional(),
})

export async function GET(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const status = searchParams.get("status")
  const campaignId = searchParams.get("campaignId")
  const archived = searchParams.get("archived")
  const query = (searchParams.get("q") || "").trim()
  const page = Math.max(1, Number(searchParams.get("page")) || 1)
  const pageSize = Math.min(500, Math.max(1, Number(searchParams.get("pageSize")) || 50))

  const where: Record<string, unknown> = { userId }
  if (status) where.status = status
  if (campaignId) where.campaignId = campaignId
  if (archived === "1") where.archived = true
  if (archived === "0") where.archived = false
  if (query) where.business = { name: { contains: query, mode: "insensitive" } }

  const [leads, total] = await Promise.all([
    db.lead.findMany({
      where,
      select: {
        id: true,
        status: true,
        archived: true,
        createdAt: true,
        business: {
          select: {
            name: true,
            city: true,
            email: true,
            phone: true,
            website: true,
            category: { select: { name: true } },
          },
        },
        opportunity: { select: { score: true, recommendedService: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.lead.count({ where }),
  ])

  return NextResponse.json({ leads, total, page, pageSize })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = createLeadSchema.parse(body)

    const existingLead = await db.lead.findFirst({
      where: { userId, businessId: data.businessId },
    })

    if (existingLead) {
      return NextResponse.json({ lead: existingLead, existing: true })
    }

    const quota = await consumeDailyQuota(userId, "lead")
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily lead limit reached (${quota.limit}). Upgrade your plan for more saved leads.` },
        { status: 429 }
      )
    }

    const business = await db.business.findFirst({
      where: { id: data.businessId, ...visibleBusinessFilter(userId) },
      include: { observations: true, category: true },
    })

    if (!business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 })
    }

    const profile = await db.freelancerProfile.findUnique({
      where: { userId },
      include: { skills: { include: { skill: true } }, services: { include: { service: true } } },
    })

    // Validate the campaign before any writes: returning 404 after creating
    // the Opportunity row below would leave an orphan behind.
    if (data.campaignId) {
      const campaign = await db.campaign.findFirst({
        where: { id: data.campaignId, userId },
      })
      if (!campaign) {
        return NextResponse.json({ error: "Campaign not found" }, { status: 404 })
      }
    }

    let opportunityId: string | undefined

    if (profile) {
      const scoreResult = calculateOpportunityScore(
        {
          id: business.id,
          name: business.name,
          category: business.category?.name,
          website: business.website,
          phone: business.phone,
          email: business.email,
          rating: toNumberOrNull(business.rating),
          reviewCount: business.reviewCount,
          latitude: business.latitude,
          longitude: business.longitude,
          retrievedAt: business.retrievedAt || new Date(),
          observations: business.observations.map((o) => ({
            type: o.type,
            evidence: o.evidence || "",
            confidence: o.confidence || 0,
          })),
        },
        {
          skills: profile.skills.map((s) => ({ name: s.skill.name })),
          services: profile.services.map((s) => ({ name: s.service.name })),
          targetCategories: profile.preferredIndustries || "",
        }
      )

      const opportunity = await db.opportunity.create({
        data: {
          businessId: business.id,
          profileId: profile.id,
          type: "WEBSITE",
          confidence: scoreResult.score / 100,
          evidence: JSON.stringify(scoreResult.evidence),
          reasoning: JSON.stringify(scoreResult.reasoning),
          score: scoreResult.score,
          scoreBreakdown: JSON.stringify(scoreResult.breakdown),
          priority: scoreResult.priority,
          recommendedService: scoreResult.recommendedService,
          suggestedPitch: scoreResult.suggestedPitch,
          status: "NEW",
        },
      })
      opportunityId = opportunity.id
    }

    // The unique index on (userId, businessId) is the real guard; the
    // findFirst above is just a fast path. A concurrent request can still win
    // the race, so handle P2002 by returning the lead that already exists.
    let lead
    try {
      lead = await db.lead.create({
        data: {
          userId,
          businessId: data.businessId,
          campaignId: data.campaignId,
          notes: data.notes,
          status: "DRAFT",
          opportunityId,
        },
      })
    } catch (createError) {
      if (createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002") {
        // The other request won: our Opportunity row was never linked, so
        // remove it rather than leaving an orphan.
        if (opportunityId) {
          await db.opportunity.deleteMany({ where: { id: opportunityId } }).catch(() => {})
        }
        const existing = await db.lead.findFirst({
          where: { userId, businessId: data.businessId },
        })
        if (existing) return NextResponse.json({ lead: existing, existing: true })
      }
      throw createError
    }

    if (business) {
      await createNotification(
        userId,
        "lead_created",
        "New lead saved",
        `You saved ${business.name} as a lead`
      )
    }

    return NextResponse.json({ lead }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
