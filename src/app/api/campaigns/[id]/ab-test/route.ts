import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { captureRouteError } from "@/lib/sentry"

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

const abTestSchema = z.object({
  // One transaction creates two rows per lead, so keep the cohort bounded.
  leadIds: z.array(z.string()).min(2).max(200),
  subjectA: z.string().min(1),
  subjectB: z.string().min(1),
  bodyA: z.string().optional(),
  bodyB: z.string().optional(),
})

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

  try {
    const body = await req.json()
    const data = abTestSchema.parse(body)

    // Dedupe before the existence check: findMany returns unique rows, so a
    // repeated id would make the count mismatch and 404 leads that do exist.
    const leadIds = [...new Set(data.leadIds)]

    const leads = await db.lead.findMany({
      where: { id: { in: leadIds }, userId, campaignId: id },
    })

    if (leads.length !== leadIds.length) {
      return NextResponse.json({ error: "Some leads not found" }, { status: 404 })
    }

    const shuffled = [...leads].sort(() => Math.random() - 0.5)
    const mid = Math.ceil(shuffled.length / 2)
    const groupA = shuffled.slice(0, mid)
    const groupB = shuffled.slice(mid)

    // A retried request must not give each lead a second pitch. Refuse up front
    // if any selected lead already has draft outreach.
    const alreadyDrafted = await db.outreach.findMany({
      where: { leadId: { in: leadIds }, status: "DRAFT" },
      select: { leadId: true },
    })
    if (alreadyDrafted.length > 0) {
      return NextResponse.json(
        { error: "Those leads already have a draft. Send or delete it before running a new A/B test." },
        { status: 409 }
      )
    }

    const created: { id: string; variant: string; leadId: string }[] = []

    // One transaction, so a mid-run failure cannot leave half a cohort drafted
    // with no record of the test.
    await db.$transaction(async (tx) => {
      for (const lead of groupA) {
        const outreach = await tx.outreach.create({
          data: {
            leadId: lead.id,
            subject: data.subjectA,
            body: data.bodyA || "",
            status: "DRAFT",
          },
        })
        created.push({ id: outreach.id, variant: "A", leadId: lead.id })
      }

      for (const lead of groupB) {
        const outreach = await tx.outreach.create({
          data: {
            leadId: lead.id,
            subject: data.subjectB,
            body: data.bodyB || "",
            status: "DRAFT",
          },
        })
        created.push({ id: outreach.id, variant: "B", leadId: lead.id })
      }
    })

    return NextResponse.json({
      created: created.length,
      variantA: groupA.length,
      variantB: groupB.length,
      outreach: created,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
