import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { analyzeWebsite, UnsafeUrlError } from "@/lib/ai"
import { visibleBusinessFilter } from "@/lib/business-visibility"
import { consumeDailyQuota } from "@/lib/quota"
import { captureRouteError } from "@/lib/sentry"

const schema = z.object({ businessId: z.string() })

export async function POST(req: Request) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const { businessId } = schema.parse(await req.json())
    const business = await db.business.findFirst({
      where: { id: businessId, ...visibleBusinessFilter(userId) },
      select: { id: true, website: true },
    })
    if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 })
    if (!business.website) {
      return NextResponse.json({ error: "This business has no website to analyze" }, { status: 400 })
    }

    const quota = await consumeDailyQuota(userId, "search")
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily analysis limit reached (${quota.limit}). Upgrade your plan for more.` },
        { status: 429 }
      )
    }

    try {
      const analysis = await analyzeWebsite(business.website)
      await db.businessObservation.create({
        data: {
          businessId: business.id,
          type: "WEBSITE_ANALYSIS",
          evidence: JSON.stringify(analysis),
          source: "website-analysis",
          confidence: analysis.score / 100,
        },
      })
      return NextResponse.json({ analysis })
    } catch (error) {
      if (error instanceof UnsafeUrlError) {
        return NextResponse.json({ error: error.message }, { status: 400 })
      }
      throw error
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
