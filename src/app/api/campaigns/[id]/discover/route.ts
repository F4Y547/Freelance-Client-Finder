import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { calculateOpportunityScore } from "@/lib/scoring"
import { resolveCoords } from "@/lib/scraper/geocode"
import { haversineKm } from "@/lib/format"

const MAX_CANDIDATES = 500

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

export async function POST(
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

  const profile = await db.freelancerProfile.findUnique({
    where: { userId },
    include: { skills: { include: { skill: true } }, services: { include: { service: true } } },
  })

  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 })
  }

  let categories: string[] = []
  try {
    categories = JSON.parse(campaign.categories || "[]")
  } catch {}

  const where: Record<string, unknown> = {}
  if (categories.length > 0) {
    where.category = { name: { in: categories } }
  }

  let businesses = await db.business.findMany({
    where,
    include: { category: true, observations: true },
    take: MAX_CANDIDATES,
  })
  const candidateCount = businesses.length

  const campaignLocation = campaign.location
  const campaignRadius = campaign.radius || 10

  if (campaignLocation) {
    const coords = await resolveCoords(campaignLocation)
    if (!coords) {
      return NextResponse.json(
        { error: `Could not resolve coordinates for "${campaignLocation}". Check the location and try again.` },
        { status: 400 }
      )
    }

    const centerLat = Number(coords.lat)
    const centerLng = Number(coords.lon)
    businesses = businesses.filter((b) => {
      if (b.latitude == null || b.longitude == null) return false
      return haversineKm(centerLat, centerLng, b.latitude, b.longitude) <= campaignRadius
    })
  }

  // A user may hold only one lead per business, so the check cannot be scoped
  // to this campaign: a business saved under another campaign is still a
  // duplicate and would fail the unique index on (userId, businessId).
  const existingLeads = await db.lead.findMany({
    where: { userId },
    select: { businessId: true, campaignId: true },
  })
  const existingBusinessIds = new Set(existingLeads.map((l) => l.businessId))

  const freelancer = {
    skills: profile.skills.map((fs) => ({ name: fs.skill.name })),
    services: profile.services.map((fs) => ({ name: fs.service.name })),
    targetCategories: categories.length > 0 ? JSON.stringify(categories) : undefined,
  }

  let created = 0
  let skipped = 0
  for (const business of businesses) {
    if (existingBusinessIds.has(business.id)) {
      skipped++
      continue
    }

    const businessData = {
      ...business,
      latitude: business.latitude,
      longitude: business.longitude,
      retrievedAt: business.retrievedAt || new Date(),
    }

    const opportunity = await calculateOpportunityScore(businessData as never, freelancer)
    if (opportunity.score < campaign.opportunityThreshold) continue

    // Create the lead first so a duplicate never leaves an orphan Opportunity.
    // The unique index is the authority; a concurrent request may still win
    // the race, which the P2002 branch below handles.
    let linkedOpportunityId: string | undefined
    try {
      const lead = await db.lead.create({
        data: {
          userId,
          businessId: business.id,
          campaignId: id,
          status: "DRAFT",
          savedAt: new Date(),
        },
      })

      const opp = await db.opportunity.create({
        data: {
          businessId: business.id,
          profileId: profile.id,
          type: "SCORING",
          confidence: opportunity.score / 100,
          score: opportunity.score,
          scoreBreakdown: JSON.stringify(opportunity.breakdown),
          recommendedService: opportunity.recommendedService,
          suggestedPitch: opportunity.suggestedPitch,
        },
      })

      await db.lead.update({ where: { id: lead.id }, data: { opportunityId: opp.id } })
      linkedOpportunityId = opp.id
    } catch (createError) {
      if (!(createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002")) {
        throw createError
      }
      // Someone else already saved this business: attach it to this campaign
      // if it is unattached, and never create a duplicate lead.
      const existing = await db.lead.findFirst({
        where: { userId, businessId: business.id },
      })
      if (existing && !existing.campaignId) {
        await db.lead.update({ where: { id: existing.id }, data: { campaignId: id } })
      }
      if (!linkedOpportunityId) {
        skipped++
        continue
      }
    }

    created++
  }

  return NextResponse.json({
    created,
    skipped,
    total: businesses.length,
    scanned: candidateCount,
    capped: candidateCount === MAX_CANDIDATES,
  })
}