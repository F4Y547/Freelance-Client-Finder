import { NextResponse } from "next/server"
import { createHmac, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { db } from "@/lib/db"
import { applyOutreachEvent } from "@/lib/email"
import { captureRouteError } from "@/lib/sentry"

const MAX_SIGNATURE_AGE_MS = 5 * 60 * 1000

const webhookSchema = z.object({
  outreachId: z.string(),
  event: z.enum(["delivered", "bounced", "opened", "clicked", "replied"]),
  metadata: z.record(z.string(), z.unknown()).optional(),
  // Provider-supplied unique id, used to make retries idempotent.
  eventId: z.string().optional(),
})

function isAuthorized(req: Request, rawBody: string): boolean {
  const secret = process.env.EMAIL_WEBHOOK_SECRET
  if (!secret) return false

  const signature = req.headers.get("x-webhook-signature")
  const timestamp = req.headers.get("x-webhook-timestamp")
  if (!signature || !timestamp) return false

  const sentAt = Number(timestamp)
  if (!Number.isFinite(sentAt)) return false
  // Reject replays outside a short window.
  if (Math.abs(Date.now() - sentAt) > MAX_SIGNATURE_AGE_MS) return false

  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  const provided = signature.replace(/^sha256=/, "")
  if (provided.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
}

export async function POST(req: Request) {
  if (!process.env.EMAIL_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 })
  }
  const rawBody = await req.text()
  if (!isAuthorized(req, rawBody)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 })
  }

  try {
    const data = webhookSchema.parse(JSON.parse(rawBody))

    const outreach = await db.outreach.findUnique({
      where: { id: data.outreachId },
      include: { lead: { include: { business: true } } },
    })
    if (!outreach) {
      return NextResponse.json({ error: "Outreach not found" }, { status: 404 })
    }

    const eventType = data.event.toUpperCase()
    
    // Providers retry. A unique table key (not a metadata substring, which
    // matched event id prefixes and crossed tenants) is the dedupe authority.
    if (data.eventId) {
      try {
        await db.paddleWebhookEvent.create({ data: { eventId: `email:${data.eventId}` } })
      } catch {
        return NextResponse.json({ success: true, duplicate: true })
      }
    }

    await db.$transaction(async (tx) => {
      await tx.outreachEvent.create({
        data: {
          outreachId: data.outreachId,
          type: eventType,
          metadata: JSON.stringify({
            ...(data.metadata ?? {}),
            ...(data.eventId ? { eventId: data.eventId } : {}),
          }),
        },
      })

      await applyOutreachEvent(
        eventType,
        {
          outreachId: data.outreachId,
          leadId: outreach.leadId,
          leadUserId: outreach.lead.userId,
          leadStatus: outreach.lead.status,
          recipientEmail: outreach.lead.business?.email ?? null,
        },
        tx
      )
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
