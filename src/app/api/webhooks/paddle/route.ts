import { EventName, type EventEntity } from "@paddle/paddle-node-sdk"
import { db } from "@/lib/db"
import { getPaddle, planNameForPriceId } from "@/lib/paddle"

type PaddleSubscriptionData = {
  id: string
  customerId?: string | null
  status: string
  createdAt: string
  nextBilledAt?: string | null
  currentBillingPeriod?: { startsAt: string; endsAt: string } | null
  scheduledChange?: { action?: string; effectiveAt?: string | null } | null
  customData?: Record<string, unknown> | null
  items?: Array<{ priceId?: string; price?: { id?: string } }>
}

type PaddleCustomerData = {
  id: string
  email: string
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value ? value : null
}

async function findUser(
  data: PaddleSubscriptionData
): Promise<{ id: string; email: string } | null> {
  const customUserId = stringValue(data.customData?.userId)
  const customEmail = stringValue(data.customData?.email)
  const customerId = stringValue(data.customerId)

  if (customUserId) {
    const user = await db.user.findUnique({
      where: { id: customUserId },
      select: { id: true, email: true },
    })
    if (user) return user
  }
  if (customEmail) {
    const user = await db.user.findUnique({
      where: { email: customEmail.toLowerCase() },
      select: { id: true, email: true },
    })
    if (user) return user
  }
  if (customerId) {
    const user = await db.user.findFirst({
      where: { paddleCustomerId: customerId },
      select: { id: true, email: true },
    })
    if (user) return user
  }
  return null
}

async function saveSubscription(event: EventEntity) {
  const data = event.data as unknown as PaddleSubscriptionData
  const user = await findUser(data)
  if (!user) {
    console.warn("[paddle-webhook] no app user for subscription", data.id)
    return
  }

  const existing = await db.subscription.findUnique({ where: { userId: user.id } })
  if (existing?.lastEventAt && existing.lastEventAt >= new Date(event.occurredAt)) {
    return // Older or duplicate delivery — Paddle does not guarantee ordering.
  }

  // Only the signed price ids in server configuration map to a paid plan;
  // customData comes from the client-side checkout and must not be trusted.
  const priceId =
    stringValue(data.items?.[0]?.priceId) ?? stringValue(data.items?.[0]?.price?.id) ?? ""
  const planName = planNameForPriceId(priceId)
  const plan = await db.billingPlan.findFirst({ where: { name: planName ?? "FREE" } })
  if (!plan) {
    console.warn("[paddle-webhook] unknown plan for price", priceId)
    return
  }

  const rawStatus = (data.status || "").toLowerCase()
  const canceled = rawStatus === "canceled"
  const entitled = (rawStatus === "active" || rawStatus === "trialing") && planName !== null
  const subscriptionStatus = canceled
    ? "CANCELED"
    : rawStatus === "paused"
      ? "PAUSED"
      : entitled
        ? "ACTIVE"
        : "PAST_DUE"
  const scheduledCancel =
    data.scheduledChange?.action === "cancel"
      ? data.scheduledChange.effectiveAt
        ? new Date(data.scheduledChange.effectiveAt)
        : null
      : null
  const period =
    data.currentBillingPeriod ??
    (data.nextBilledAt
      ? { startsAt: data.createdAt, endsAt: data.nextBilledAt }
      : null)

  await db.subscription.upsert({
    where: { userId: user.id },
    update: {
      planId: plan.id,
      status: subscriptionStatus,
      currentPeriodStart: new Date(period?.startsAt ?? data.createdAt),
      currentPeriodEnd: new Date(period?.endsAt ?? data.nextBilledAt ?? data.createdAt),
      cancelAt: canceled ? new Date() : scheduledCancel,
      paddleCustomerId: stringValue(data.customerId),
      paddleSubscriptionId: data.id,
      lastEventAt: new Date(event.occurredAt),
    },
    create: {
      userId: user.id,
      planId: plan.id,
      status: subscriptionStatus,
      currentPeriodStart: new Date(period?.startsAt ?? data.createdAt),
      currentPeriodEnd: new Date(period?.endsAt ?? data.nextBilledAt ?? data.createdAt),
      cancelAt: canceled ? new Date() : scheduledCancel,
      paddleCustomerId: stringValue(data.customerId),
      paddleSubscriptionId: data.id,
      lastEventAt: new Date(event.occurredAt),
    },
  })

  await db.user.update({
    where: { id: user.id },
    data: {
      plan: entitled ? plan.name : "FREE",
      ...(stringValue(data.customerId) ? { paddleCustomerId: data.customerId } : {}),
    },
  })
}

async function saveCustomer(event: EventEntity) {
  const data = event.data as unknown as PaddleCustomerData
  const user = await db.user.findUnique({
    where: { email: data.email.toLowerCase() },
    select: { id: true },
  })
  if (!user) return
  await db.user.update({
    where: { id: user.id },
    data: { paddleCustomerId: data.id },
  })
}

async function processEvent(event: EventEntity) {
  switch (event.eventType) {
    case EventName.SubscriptionCreated:
    case EventName.SubscriptionUpdated:
    case EventName.SubscriptionCanceled:
      return saveSubscription(event)
    case EventName.CustomerCreated:
    case EventName.CustomerUpdated:
      return saveCustomer(event)
    default:
      // transaction.* and other subscribed events are informational here.
      return
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("paddle-signature") ?? ""
  const rawBody = await request.text()
  const secret = process.env.PADDLE_WEBHOOK_SECRET

  if (!signature || !rawBody || !secret) {
    return Response.json({ error: "Missing signature, body, or secret" }, { status: 400 })
  }

  try {
    const event = await getPaddle().webhooks.unmarshal(rawBody, secret, signature)

    // Paddle retries with the same event id. Only the first delivery applies.
    try {
      await db.paddleWebhookEvent.create({ data: { eventId: event.eventId } })
    } catch {
      return Response.json({ received: true, duplicate: true })
    }

    await processEvent(event)
    return Response.json({ received: true })
  } catch (error) {
    console.error("[paddle-webhook] failed", error)
    // Any non-2xx makes Paddle retry — never acknowledge a failed delivery.
    return Response.json({ error: "Webhook handler failed" }, { status: 500 })
  }
}
