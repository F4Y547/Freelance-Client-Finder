import { Prisma } from "@prisma/client"
import { db } from "./db"
import { calculateOpportunityScore } from "./scoring"
import { resolveCoords } from "./scraper/geocode"
import { haversineKm } from "./format"
import { visibleBusinessFilter } from "./business-visibility"
import { consumeDailyQuota } from "./quota"

const MAX_CANDIDATES = 500

export async function runCampaignDiscovery(userId: string, id: string) {
  const campaign = await db.campaign.findUnique({ where: { id } })
  if (!campaign || campaign.userId !== userId) {
    return { error: "Campaign not found" as const, status: 404 as const }
  }

  const profile = await db.freelancerProfile.findUnique({
    where: { userId },
    include: { skills: { include: { skill: true } }, services: { include: { service: true } } },
  })
  if (!profile) return { error: "Profile not found" as const, status: 404 as const }

  let categories: string[] = []
  try {
    categories = JSON.parse(campaign.categories || "[]")
  } catch {}

  const where: Record<string, unknown> = { AND: [visibleBusinessFilter(userId)] }
  if (categories.length > 0) where.category = { name: { in: categories } }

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
      return {
        error: `Could not resolve coordinates for "${campaignLocation}". Check the location and try again.` as const,
        status: 400 as const,
      }
    }
    const centerLat = Number(coords.lat)
    const centerLng = Number(coords.lon)
    businesses = businesses.filter((b) => {
      if (b.latitude == null || b.longitude == null) return false
      return haversineKm(centerLat, centerLng, b.latitude, b.longitude) <= campaignRadius
    })
  }

  const existingLeads = await db.lead.findMany({ where: { userId }, select: { businessId: true } })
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
    const opportunity = calculateOpportunityScore(
      {
        ...business,
        category: business.category?.name,
        retrievedAt: business.retrievedAt || new Date(),
        observations: business.observations.map((o) => ({
          type: o.type,
          evidence: o.evidence || "",
          confidence: o.confidence || 0,
        })),
      },
      freelancer
    )
    if (opportunity.score < campaign.opportunityThreshold) continue

    const quota = await consumeDailyQuota(userId, "lead")
    if (!quota.allowed) {
      skipped++
      continue
    }

    let linkedOpportunityId: string | undefined
    try {
      const lead = await db.lead.create({
        data: { userId, businessId: business.id, campaignId: id, status: "DRAFT", savedAt: new Date() },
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
          evidence: JSON.stringify(opportunity.evidence),
          reasoning: JSON.stringify(opportunity.reasoning),
          priority: opportunity.priority,
        },
      })
      await db.lead.update({ where: { id: lead.id }, data: { opportunityId: opp.id } })
      linkedOpportunityId = opp.id
    } catch (createError) {
      if (!(createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002")) {
        throw createError
      }
      const existing = await db.lead.findFirst({ where: { userId, businessId: business.id } })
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

  return { created, skipped, total: businesses.length, scanned: candidateCount, capped: candidateCount === MAX_CANDIDATES }
}
