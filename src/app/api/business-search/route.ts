import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { calculateOpportunityScore } from "@/lib/scoring"
import { resolveCoords } from "@/lib/scraper/geocode"
import { captureRouteError } from "@/lib/sentry"

const searchSchema = z.object({
  location: z.string().min(1),
  radius: z.number().min(1).max(500).default(10),
  categories: z.array(z.string()).optional(),
  minScore: z.number().min(0).max(100).default(0),
  sortBy: z.enum(["score", "distance", "newest"]).default("score"),
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(20),
  hasWebsite: z.boolean().optional(),
  hasEmail: z.boolean().optional(),
  hasPhone: z.boolean().optional(),
  minRating: z.number().optional(),
})

import { haversineKm } from "@/lib/format"
import { toNumberOrNull } from "@/lib/format"
import { visibleBusinessFilter } from "@/lib/business-visibility"
import { consumeDailyQuota } from "@/lib/quota"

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

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const quota = await consumeDailyQuota(userId, "search")
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily search limit reached (${quota.limit}). Upgrade your plan for more searches.` },
      { status: 429 }
    )
  }

  try {
    const body = await req.json()
    const filters = searchSchema.parse(body)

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

    const freelancer = {
      skills: profile.skills.map((s) => ({ name: s.skill.name })),
      services: profile.services.map((s) => ({ name: s.service.name })),
      targetCategories: profile.preferredIndustries || "",
    }

    const coords = await resolveCoords(filters.location)

    const where: Record<string, unknown> = {
      // Imported prospects are private; `AND` keeps this separate from the
      // coordinate OR clause added below.
      AND: [visibleBusinessFilter(userId)],
      ...(filters.categories && filters.categories.length > 0
        ? { category: { name: { in: filters.categories } } }
        : {}),
      ...(filters.hasWebsite ? { website: { not: null } } : {}),
      ...(filters.hasEmail ? { email: { not: null } } : {}),
      ...(filters.hasPhone ? { phone: { not: null } } : {}),
      ...(filters.minRating ? { rating: { gte: filters.minRating } } : {}),
    }

    if (coords) {
      const lat = Number(coords.lat)
      const lon = Number(coords.lon)
      const latDelta = filters.radius / 111
      const cos = Math.cos((lat * Math.PI) / 180)
      const lonDelta = filters.radius / (111 * (Math.abs(cos) < 0.01 ? 0.01 : cos))
      where.OR = [
        { latitude: { gte: lat - latDelta, lte: lat + latDelta }, longitude: { gte: lon - lonDelta, lte: lon + lonDelta } },
        { latitude: null },
      ]
    }

    const businesses = await db.business.findMany({
      where,
      include: {
        category: true,
        observations: true,
      },
      orderBy: { createdAt: "desc" },
      take: MAX_CANDIDATES,
    })

    const scored = businesses
      .map((business) => {
        const opportunity = calculateOpportunityScore(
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
          freelancer
        )

        const distanceKm =
          coords && business.latitude != null && business.longitude != null
            ? Math.round(
                haversineKm(Number(coords.lat), Number(coords.lon), business.latitude, business.longitude) * 10
              ) / 10
            : null

        return { business, opportunity, distanceKm }
      })
      .filter((entry) => filters.minScore === 0 || entry.opportunity.score >= filters.minScore)
      .filter((entry) => {
        if (!coords) return true
        if (entry.distanceKm !== null) return entry.distanceKm <= filters.radius
        const query = filters.location.toLowerCase()
        const city = entry.business.city?.toLowerCase() || ""
        return city.length > 0 && query.includes(city)
      })

    if (filters.sortBy === "score") {
      scored.sort((a, b) => b.opportunity.score - a.opportunity.score)
    } else if (filters.sortBy === "distance" && coords) {
      scored.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
    } else {
      scored.sort(
        (a, b) => new Date(b.business.createdAt).getTime() - new Date(a.business.createdAt).getTime()
      )
    }

    const total = scored.length
    const start = (filters.page - 1) * filters.pageSize
    const pageItems = scored
      .slice(start, start + filters.pageSize)
      .map(({ business, opportunity, distanceKm }) => ({ ...business, opportunity, distanceKm }))

    return NextResponse.json({
      businesses: pageItems,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      locationResolved: Boolean(coords),
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
