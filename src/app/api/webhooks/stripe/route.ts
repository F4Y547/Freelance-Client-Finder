import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { db } from "@/lib/db"
import { logAudit } from "@/lib/audit"
import { getStripe } from "@/lib/stripe"

/**
 * The only path that changes a paid plan. Checkout just sends the browser to
 * Stripe; every grant here goes through signature-verified webhook events, so
 * a client can never grant itself a subscription by calling the API.
 *
 * Handlers write absolute state (upserts/updates), which makes Stripe's
 * retries safe without an event store: replaying an event lands on the same
 * rows with the same values.
 */

function mapStatus(status: Stripe.Subscription.Status): string {
  switch (status) {
    case "active":
    case "trialing":
      return "ACTIVE"
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "incomplete_expired":
      return "PAST_DUE"
    case "paused":
      return "PAUSED"
    default:
      return "CANCELED"
  }
}

function stripeId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null
  return typeof value === "string" ? value : value.id
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const userId = session.client_reference_id || session.metadata?.userId
  const planId = session.metadata?.planId
  if (!userId || !planId) return

  const [plan, user] = await Promise.all([
    db.billingPlan.findUnique({ where: { id: planId } }),
    db.user.findUnique({ where: { id: userId }, select: { id: true } }),
  ])
  if (!user || !plan || !plan.isActive) return

  const sub =
    typeof session.subscription === "object" && session.subscription ? session.subscription : null
  const item = sub?.items.data[0]
  const now = new Date()
  const periodStart = item?.current_period_start
    ? new Date(item.current_period_start * 1000)
    : now
  const periodEnd = item?.current_period_end
    ? new Date(item.current_period_end * 1000)
    : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  const status = sub ? mapStatus(sub.status) : "PAST_DUE"
  const customerId = stripeId(session.customer)
  const subscriptionId = stripeId(session.subscription)
  // A completed checkout event can arrive for an unpaid invoice (async payment
  // methods, trials that failed to convert). Never grant a paid plan until the
  // money is actually settled and the subscription is active.
  const entitled = session.payment_status === "paid" && status === "ACTIVE" && Boolean(subscriptionId)

  await db.$transaction(async (tx) => {
    await tx.subscription.upsert({
      where: { userId },
      update: {
        planId,
        status,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAt: null,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
      },
      create: {
        userId,
        planId,
        status,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
      },
    })
    await tx.user.update({
      where: { id: userId },
      data: { plan: entitled ? plan.name : "FREE", ...(customerId ? { stripeCustomerId: customerId } : {}) },
    })
  })

  await logAudit(userId, "billing.checkout_completed", "subscription", userId, {
    planId,
    status,
    subscriptionId,
  })
}

async function handleSubscriptionUpdated(sub: Stripe.Subscription) {
  const record = await db.subscription.findUnique({ where: { stripeSubscriptionId: sub.id } })
  if (!record) return

  const item = sub.items.data[0]
  const status = mapStatus(sub.status)
  const customerId = stripeId(sub.customer)

  const wantedPlanId = sub.metadata?.planId || record.planId
  const plan = await db.billingPlan.findUnique({ where: { id: wantedPlanId } })
  const planId = plan && plan.isActive ? plan.id : record.planId
  const planName = plan && plan.isActive ? plan.name : null
  const cancelled = status === "CANCELED"

  await db.subscription.update({
    where: { id: record.id },
    data: {
      status,
      planId,
      currentPeriodStart: item?.current_period_start
        ? new Date(item.current_period_start * 1000)
        : record.currentPeriodStart,
      currentPeriodEnd: item?.current_period_end
        ? new Date(item.current_period_end * 1000)
        : record.currentPeriodEnd,
      cancelAt: sub.cancel_at ? new Date(sub.cancel_at * 1000) : null,
      ...(customerId ? { stripeCustomerId: customerId } : {}),
    },
  })

  await db.user.update({
    where: { id: record.userId },
    data: {
      // past_due / unpaid / paused / canceled must never retain paid features.
      plan: !cancelled && status === "ACTIVE" && planName ? planName : "FREE",
      ...(customerId ? { stripeCustomerId: customerId } : {}),
    },
  })
}

async function handleSubscriptionDeleted(sub: Stripe.Subscription) {
  const record = await db.subscription.findUnique({ where: { stripeSubscriptionId: sub.id } })
  if (!record) return

  await db.subscription.update({
    where: { id: record.id },
    data: { status: "CANCELED", cancelAt: new Date() },
  })
  await db.user.update({ where: { id: record.userId }, data: { plan: "FREE" } })
  await logAudit(record.userId, "billing.canceled", "subscription", record.id, {
    subscriptionId: sub.id,
  })
}

async function handleInvoicePaymentFailed(invoice: Stripe.Invoice) {
  // Stripe's SDK moved this field across invoice versions; read it defensively.
  const subscriptionRef = (invoice as unknown as { subscription?: string | { id: string } | null }).subscription
  const subscriptionId = stripeId(subscriptionRef)
  if (!subscriptionId) return
  const record = await db.subscription.findUnique({ where: { stripeSubscriptionId: subscriptionId } })
  if (!record) return

  await db.subscription.update({ where: { id: record.id }, data: { status: "PAST_DUE" } })
  await db.user.update({ where: { id: record.userId }, data: { plan: "FREE" } })
  await logAudit(record.userId, "billing.payment_failed", "subscription", record.id, {
    subscriptionId,
  })
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret || !process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 })
  }

  const signature = req.headers.get("stripe-signature")
  const rawBody = await req.text()
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature" }, { status: 401 })
  }

  let event: Stripe.Event
  try {
    // constructEventAsync verifies the HMAC and the timestamp tolerance
    // internally; a tampered body or replayed-old payload throws here.
    event = await getStripe().webhooks.constructEventAsync(rawBody, signature, secret)
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 })
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session)
        break
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription)
        break
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription)
        break
      case "invoice.payment_failed":
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice)
        break
      default:
        break
    }
    return NextResponse.json({ received: true })
  } catch (err) {
    console.error("stripe webhook failed", event.type, err)
    // Non-2xx makes Stripe retry, which is what we want for a transient DB error.
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 })
  }
}
