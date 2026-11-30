import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { calculateOpportunityScore } from "@/lib/scoring"
import { toNumberOrNull } from "@/lib/format"
import { visibleBusinessFilter } from "@/lib/business-visibility"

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

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const business = await db.business.findFirst({
    where: { id, ...visibleBusinessFilter(userId) },
    include: {
      category: true,
      observations: true,
    },
  })

  if (!business) {
    return NextResponse.json({ error: "Business not found" }, { status: 404 })
  }

  const profile = await db.freelancerProfile.findUnique({
    where: { userId },
    include: {
      skills: { include: { skill: true } },
      services: { include: { service: true } },
    },
  })

  let opportunity = null
  if (profile) {
    const freelancer = {
      skills: profile.skills.map((s) => ({ name: s.skill.name })),
      services: profile.services.map((s) => ({ name: s.service.name })),
      targetCategories: profile.preferredIndustries || "",
    }

    opportunity = calculateOpportunityScore(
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
  }

  return NextResponse.json({ business, opportunity })
}
