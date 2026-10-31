import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { LEAD_STATUSES } from "@/lib/constants"
import { logAudit } from "@/lib/audit"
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

const bulkSchema = z.object({
  action: z.enum(["archive", "unarchive", "delete", "status"]),
  leadIds: z.array(z.string()).min(1).max(500),
  status: z.enum(LEAD_STATUSES).optional(),
})

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const data = bulkSchema.parse(body)

    if (data.action === "status" && !data.status) {
      return NextResponse.json(
        { error: "status is required when action is 'status'" },
        { status: 400 }
      )
    }

    const leadIds = [...new Set(data.leadIds)]

    const leads = await db.lead.findMany({
      where: { id: { in: leadIds }, userId },
    })

    if (leads.length !== leadIds.length) {
      return NextResponse.json({ error: "Some leads not found" }, { status: 404 })
    }

    let affected = 0

    if (data.action === "archive") {
      const result = await db.lead.updateMany({
        where: { id: { in: data.leadIds }, userId },
        data: { archived: true },
      })
      affected = result.count
    } else if (data.action === "unarchive") {
      const result = await db.lead.updateMany({
        where: { id: { in: data.leadIds }, userId },
        data: { archived: false },
      })
      affected = result.count
    } else if (data.action === "status" && data.status) {
      const nextStatus = data.status
      const changing = leads.filter((lead) => lead.status !== nextStatus)

      affected = await db.$transaction(async (tx) => {
        const result = await tx.lead.updateMany({
          where: { id: { in: changing.map((lead) => lead.id) }, userId },
          data: { status: nextStatus },
        })

        for (const lead of changing) {
          await tx.leadStatusHistory.create({
            data: {
              leadId: lead.id,
              fromStatus: lead.status,
              toStatus: nextStatus,
              reason: "Bulk status update",
            },
          })
        }

        return result.count
      })
    } else if (data.action === "delete") {
      const result = await db.lead.deleteMany({
        where: { id: { in: data.leadIds }, userId },
      })
      affected = result.count
      // Deleting a lead cascades its outreach, events and status history, so
      // record what went away before it is gone.
      await logAudit(userId, "LEADS_DELETED", "Lead", undefined, {
        leadIds: data.leadIds,
        count: affected,
      })
    }

    return NextResponse.json({ affected })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
