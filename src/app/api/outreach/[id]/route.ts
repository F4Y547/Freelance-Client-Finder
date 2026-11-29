import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { createNotification } from "@/lib/notify"
import { sendEmail } from "@/lib/email"
import { DAILY_SEND_LIMITS } from "@/lib/constants"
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

const updateOutreachSchema = z.object({
  status: z.enum(["DRAFT", "APPROVED", "SENT", "DO_NOT_CONTACT"]).optional(),
  subject: z.string().optional(),
  body: z.string().optional(),
})

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const outreach = await db.outreach.findUnique({
    where: { id },
    include: {
      lead: { include: { business: { include: { category: true } }, opportunity: true } },
      template: true,
      events: { orderBy: { createdAt: "desc" } },
      followUps: true,
    },
  })

  if (!outreach) {
    return NextResponse.json({ error: "Outreach not found" }, { status: 404 })
  }

  if (outreach.lead.userId !== userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
  }

  return NextResponse.json({ outreach })
}

function zoneOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  // Some engines render midnight as "24" with hour12: false.
  const hour = get("hour") % 24
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), hour, get("minute"), get("second"))
  return asUtc - at.getTime()
}

function startOfDayInTimezone(timeZone: string): Date {
  try {
    // en-CA formats as YYYY-MM-DD in the target zone; parse it as UTC midnight.
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
    // Shifting by the zone offset turns "UTC midnight of the local calendar
    // date" into the real local-midnight UTC instant. Without this, users in
    // UTC+ zones have their first hours of sends outside the quota window.
    let instant = new Date(`${today}T00:00:00.000Z`)
    for (let i = 0; i < 3; i++) {
      const refined = new Date(instant.getTime() - zoneOffsetMs(instant, timeZone))
      if (refined.getTime() === instant.getTime()) break
      instant = refined
    }
    return instant
  } catch {
    const fallback = new Date()
    fallback.setHours(0, 0, 0, 0)
    return fallback
  }
}

function isWithinWindow(start: string, end: string, timeZone: string): boolean {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date())
    const hour = parts.find((p) => p.type === "hour")?.value ?? "00"
    const minute = parts.find((p) => p.type === "minute")?.value ?? "00"
    const now = `${hour}:${minute}`
    return start <= end ? now >= start && now <= end : now >= start || now <= end
  } catch {
    return true
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const outreach = await db.outreach.findUnique({
    where: { id },
    include: { lead: true },
  })

  if (!outreach || outreach.lead.userId !== userId) {
    return NextResponse.json({ error: "Outreach not found" }, { status: 404 })
  }

  try {
    const body = await req.json()
    const data = updateOutreachSchema.parse(body)

    const updateData: Record<string, unknown> = {}
    if (data.subject !== undefined) updateData.subject = data.subject
    if (data.body !== undefined) updateData.body = data.body

    if (data.status) {
      updateData.status = data.status

      if (data.status === "APPROVED") {
        await db.outreachEvent.create({
          data: { outreachId: id, type: "APPROVED", metadata: JSON.stringify({ approvedBy: userId }) },
        })
      }

      if (data.status === "SENT") {
        // An already-sent item must never be sent again, even by a double-click.
        if (outreach.status === "SENT" && outreach.sentAt) {
          return NextResponse.json(
            { error: "This outreach has already been sent" },
            { status: 409 }
          )
        }

        // Claim the send atomically before any transport runs. Two concurrent
        // requests both passing a status check would email the prospect twice.
        const claim = await db.outreach.updateMany({
          where: { id, status: { in: ["DRAFT", "APPROVED"] } },
          data: { status: "SENDING" },
        })
        if (claim.count === 0) {
          return NextResponse.json(
            { error: "This outreach is already being sent" },
            { status: 409 }
          )
        }

        const releaseClaim = async () => {
          await db.outreach.updateMany({
            where: { id, status: "SENDING" },
            data: { status: outreach.status },
          })
        }

        // A dry run is the common path, and its releases must run even if a
        // later step throws, so the claim can never be orphaned in SENDING.
        try {
        const user = await db.user.findUnique({ where: { id: userId } })
        // Cap the user's own preference by their plan's ceiling, and fall back
        // to the plan limit rather than an unrelated hardcoded default.
        const planKey = (user?.plan ?? "FREE") as keyof typeof DAILY_SEND_LIMITS
        const planLimit: number = DAILY_SEND_LIMITS[planKey] ?? DAILY_SEND_LIMITS.FREE
        let dailyLimit = planLimit
        let autoFollowUp = true
        let parsedSettings: Record<string, unknown> = {}
        if (user?.settings) {
          try {
            const parsed = JSON.parse(user.settings) as Record<string, unknown>
            parsedSettings = parsed
            const limit = parsed.dailySendLimit
            // A user may lower their limit but not raise it above the plan.
            if (typeof limit === "number" && limit > 0) {
              dailyLimit = Math.min(limit, planLimit)
            }
            autoFollowUp = parsed.enableAutoFollowUp !== false
          } catch {}
        }

        const windowStart = typeof parsedSettings.sendingStartTime === "string" ? parsedSettings.sendingStartTime : null
        const windowEnd = typeof parsedSettings.sendingEndTime === "string" ? parsedSettings.sendingEndTime : null
        if (windowStart && windowEnd && !isWithinWindow(windowStart, windowEnd, typeof parsedSettings.timezone === "string" ? parsedSettings.timezone : "UTC")) {
          await releaseClaim()
          return NextResponse.json(
            { error: `Outside your sending window (${windowStart}–${windowEnd}). Try again later.` },
            { status: 429 }
          )
        }

        // Use the user's own timezone for the quota day, not the server's midnight.
        const sendTimezone =
          typeof parsedSettings.timezone === "string" ? parsedSettings.timezone : "UTC"
        const todayStart = startOfDayInTimezone(sendTimezone)

        const sentToday = await db.outreach.count({
          where: {
            lead: { userId },
            status: "SENT",
            sentAt: { gte: todayStart },
          },
        })

        if (sentToday >= dailyLimit) {
          await releaseClaim()
          return NextResponse.json(
            { error: `Daily sending limit reached (${dailyLimit}). Try again tomorrow.` },
            { status: 429 }
          )
        }

        const lead = await db.lead.findUnique({
          where: { id: outreach.leadId },
          include: { business: true },
        })
        if (!lead?.business?.email) {
          await releaseClaim()
          return NextResponse.json(
            { error: "This lead has no email address to send to" },
            { status: 400 }
          )
        }
        if (lead.consentStatus !== "OPTED_IN") {
          await releaseClaim()
          return NextResponse.json(
            {
              error:
                "Recipient consent must be verified before outreach. Record consent on the lead first.",
            },
            { status: 400 }
          )
        }
        if (lead.business.email) {
          const suppressed = await db.suppressionList.findFirst({
            where: { userId, email: lead.business.email.toLowerCase() },
          })
          if (suppressed) {
            await releaseClaim()
            return NextResponse.json(
              { error: `Email ${lead.business.email} is on the suppression list` },
              { status: 400 }
            )
          }
        }

        const account = await db.emailAccount.findFirst({
          where: { userId, isActive: true },
          orderBy: { isDefault: "desc" },
        })
        if (!account) {
          await releaseClaim()
          return NextResponse.json(
            { error: "Connect an email account before sending outreach" },
            { status: 400 }
          )
        }

        const sendResult = await sendEmail({
          userId,
          to: lead.business.email,
          subject: updateData.subject as string || outreach.subject,
          body: updateData.body as string || outreach.body,
          outreachId: id,
          fromEmail: account.email,
          provider: account.provider,
        })
        if (!sendResult.success) {
          await releaseClaim()
          return NextResponse.json(
            { error: sendResult.error || "Failed to send email" },
            { status: 502 }
          )
        }

        const followUpDelays = autoFollowUp
          ? Array.isArray(parsedSettings.followUpDelays) && parsedSettings.followUpDelays.length > 0
            ? parsedSettings.followUpDelays.filter((d: unknown): d is number => typeof d === "number" && d > 0)
            : [3, 7, 14]
          : []

        // Re-running a send must not stack a second identical follow-up set.
        // Match on the calendar day, since a retry computes a new timestamp.
        const existingFollowUps = await db.followUp.findMany({
          where: { outreachId: id },
          select: { scheduledAt: true },
        })
        const existingDays = new Set(
          existingFollowUps.map((f) => f.scheduledAt.toISOString().slice(0, 10))
        )
        for (const days of followUpDelays) {
          const scheduledAt = new Date()
          scheduledAt.setDate(scheduledAt.getDate() + days)
          const dayKey = scheduledAt.toISOString().slice(0, 10)
          if (existingDays.has(dayKey)) continue
          existingDays.add(dayKey)
          await db.followUp.create({
            data: {
              leadId: outreach.leadId,
              outreachId: id,
              scheduledAt,
              status: "PENDING",
            },
          })
        }

        if (sendResult.simulated) {
          // Nothing was actually sent, so put the row back where it was
          // instead of leaving it stuck in SENDING. A real send keeps the
          // claim until the final update below sets SENT. Follow-ups are
          // scheduled even for a dry run (idempotent by calendar day), so a
          // later real send to the same day reuses them instead of stacking.
          await releaseClaim()

          return NextResponse.json({
            success: true,
            simulated: true,
            message:
              "Dry run only: no transport is implemented, so nothing was sent. The outreach stays a draft and no delivery was recorded.",
            messageId: sendResult.messageId,
            followUpsScheduled: followUpDelays.length,
          })
        }

        updateData.sentAt = new Date()
        await db.lead.update({
          where: { id: outreach.leadId },
          data: { status: "CONTACTED", contactedAt: new Date() },
        })
        if (lead.status !== "CONTACTED") {
          await db.leadStatusHistory.create({
            data: {
              leadId: outreach.leadId,
              fromStatus: lead.status,
              toStatus: "CONTACTED",
              reason: "outreach sent",
            },
          })
        }
        await createNotification(
          userId,
          "outreach_sent",
          "Email sent",
          `Outreach email sent to ${lead.business.name}`
        )
        } catch (sendError) {
          // Release the claim on any unexpected failure, otherwise the row is
          // stuck in SENDING and can never be sent again.
          await releaseClaim().catch(() => {})
          throw sendError
        }
      }

      if (data.status === "DO_NOT_CONTACT") {
        await db.lead.update({
          where: { id: outreach.leadId },
          data: { status: "DO_NOT_CONTACT" },
        })
      }
    }

    const updated = await db.outreach.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ outreach: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const outreach = await db.outreach.findUnique({
    where: { id },
    include: { lead: true },
  })

  if (!outreach || outreach.lead.userId !== userId) {
    return NextResponse.json({ error: "Outreach not found" }, { status: 404 })
  }

  if (outreach.status === "SENT") {
    return NextResponse.json({ error: "Cannot delete sent outreach" }, { status: 400 })
  }

  await db.outreach.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
