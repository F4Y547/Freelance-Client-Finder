import { db } from "./db"
import { sendEmail } from "./email"
import { consumeSendQuota } from "./quota"
import { enqueueJob } from "./redis"
import { captureRouteError } from "./sentry"

const DAY_MS = 24 * 60 * 60 * 1000

export function nextRunDate(interval: string, from = new Date()): Date | null {
  const next = new Date(from)
  switch (interval) {
    case "DAILY": next.setDate(next.getDate() + 1); break
    case "WEEKLY": next.setDate(next.getDate() + 7); break
    case "MONTHLY": next.setMonth(next.getMonth() + 1); break
    default: return null
  }
  return next
}

export async function processCampaignSchedules() {
  const now = new Date()
  const campaigns = await db.campaign.findMany({
    where: { status: { in: ["DRAFT", "ACTIVE"] } },
    select: { id: true, status: true, startDate: true, endDate: true },
  })
  let activated = 0
  let completed = 0
  for (const campaign of campaigns) {
    const endPassed = campaign.endDate ? new Date(campaign.endDate).getTime() + DAY_MS <= now.getTime() : false
    const startReached = campaign.startDate ? new Date(campaign.startDate) <= now : false
    if (campaign.status === "ACTIVE" && endPassed) {
      await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED", nextRunAt: null } })
      completed++
    } else if (campaign.status === "DRAFT" && startReached) {
      if (endPassed) {
        await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED", nextRunAt: null } })
        completed++
      } else {
        const recurring = await db.campaign.findUnique({ where: { id: campaign.id }, select: { recurringInterval: true } })
        await db.campaign.update({
          where: { id: campaign.id },
          data: {
            status: "ACTIVE",
            nextRunAt: nextRunDate(recurring?.recurringInterval ?? "NONE", now),
          },
        })
        activated++
      }
    }
  }
  return { activated, completed }
}

export async function processRecurringCampaigns() {
  const due = await db.campaign.findMany({
    where: { status: "ACTIVE", nextRunAt: { lte: new Date() } },
    select: { id: true, userId: true, recurringInterval: true, nextRunAt: true },
    take: 200,
  })
  let enqueued = 0
  for (const campaign of due) {
    const queued = await enqueueJob({
      type: "campaign:discover",
      payload: { campaignId: campaign.id, userId: campaign.userId },
      createdAt: new Date().toISOString(),
    })
    // Even without Redis the worker may process this directly on its next
    // pass; advancing the schedule prevents a hot loop.
    await db.campaign.update({
      where: { id: campaign.id },
      data: { nextRunAt: nextRunDate(campaign.recurringInterval) },
    })
    if (queued) enqueued++
  }
  return { due: due.length, enqueued }
}

/** Sends due, approved-by-content follow-ups that are not already answered. */
export async function processDueFollowUps() {
  const now = new Date()
  const pending = await db.followUp.findMany({
    where: { status: "PENDING", scheduledAt: { lte: now } },
    include: { lead: { include: { business: true } } },
    take: 200,
  })
  let sent = 0
  let cancelled = 0
  let failed = 0

  for (const followUp of pending) {
    try {
      const replied = await db.outreach.count({
        where: { leadId: followUp.leadId, repliedAt: { not: null } },
      })
      if (replied > 0 || followUp.lead.status === "DO_NOT_CONTACT") {
        await db.followUp.update({ where: { id: followUp.id }, data: { status: "CANCELLED" } })
        cancelled++
        continue
      }

      const original = await db.outreach.findFirst({
        where: { leadId: followUp.leadId, status: "SENT" },
        orderBy: { sentAt: "desc" },
      })
      if (!original) continue // not a reminder for anything that was actually sent

      const email = followUp.lead.business.email
      if (!email) continue

      const suppressed = await db.suppressionList.findFirst({
        where: { userId: followUp.lead.userId, email: email.toLowerCase() },
      })
      if (suppressed) {
        await db.followUp.update({ where: { id: followUp.id }, data: { status: "CANCELLED" } })
        cancelled++
        continue
      }

      const user = await db.user.findUnique({
        where: { id: followUp.lead.userId },
        select: { plan: true, settings: true },
      })
      let dailyLimit = 10
      if (user?.plan === "PRO") dailyLimit = 50
      if (user?.plan === "BUSINESS" || user?.plan === "AGENCY") dailyLimit = 100
      try {
        const settings = JSON.parse(user?.settings || "{}") as { dailySendLimit?: number; timezone?: string }
        if (typeof settings.dailySendLimit === "number") {
          dailyLimit = Math.min(dailyLimit, settings.dailySendLimit)
        }
        const dayKey = new Intl.DateTimeFormat("en-CA", {
          timeZone: settings.timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit",
        }).format(now)
        if (!(await consumeSendQuota(followUp.lead.userId, dayKey, dailyLimit))) continue
      } catch {
        // Malformed settings: use the plan default.
      }

      const result = await sendEmail({
        userId: followUp.lead.userId,
        to: email,
        subject: `Re: ${original.subject}`,
        body: [
          `Hi ${followUp.lead.business.name},`,
          "",
          "I wanted to follow up on the message I sent recently. I'm still happy to share more detail or answer any questions.",
          "",
          "Best regards",
        ].join("\n"),
        outreachId: original.id,
        fromEmail: "",
        provider: "SMTP",
      })
      if (!result.success || result.simulated) {
        failed++
        continue
      }
      await db.followUp.update({ where: { id: followUp.id }, data: { status: "COMPLETED", completedAt: new Date() } })
      await db.lead.update({ where: { id: followUp.leadId }, data: { status: "CONTACTED", contactedAt: now } })
      sent++
    } catch (error) {
      captureRouteError(error)
      failed++
    }
  }
  return { sent, cancelled, failed, scanned: pending.length }
}

export async function runAllAutomation() {
  return {
    schedules: await processCampaignSchedules(),
    recurring: await processRecurringCampaigns(),
    followUps: await processDueFollowUps(),
  }
}
