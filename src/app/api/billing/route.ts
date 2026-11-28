import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { logAudit } from "@/lib/audit"
import { createCheckoutSession, getStripe, stripeConfigured } from "@/lib/stripe"
import { createCheckoutUrl, getPaddle, paddleConfigured } from "@/lib/paddle"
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

const subscribeSchema = z.object({ planId: z.string() })

function parseFeatures(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== "string" || !value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

type BillingPlanRow = {
  features: unknown
  [key: string]: unknown
}

function serializePlan<T extends BillingPlanRow>(plan: T): T & { features: string[] } {
  return { ...plan, features: parseFeatures(plan.features) }
}

export async function GET() {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const [plans, subscription] = await Promise.all([
    db.billingPlan.findMany({ where: { isActive: true }, orderBy: { price: "asc" } }),
    db.subscription.findFirst({
      where: { userId },
      include: { plan: true },
    }),
  ])

  return NextResponse.json({
    plans: plans.map(serializePlan),
    subscription: subscription
      ? { ...subscription, plan: serializePlan(subscription.plan) }
      : null,
  })
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const { planId } = subscribeSchema.parse(body)

    const provider = process.env.BILLING_PROVIDER
    if (provider !== "paddle" && provider !== "stripe") {
      return NextResponse.json(
        {
          error:
            "No payment provider is configured, so subscriptions cannot be changed. Set BILLING_PROVIDER to 'paddle' or 'stripe'.",
        },
        { status: 501 }
      )
    }

    const plan = await db.billingPlan.findUnique({ where: { id: planId } })
    if (!plan || !plan.isActive) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 })
    }

    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } })
    const existing = await db.subscription.findUnique({ where: { userId } })

    // Downgrade to the free plan: never takes money, so it never goes through
    // checkout. A paid subscription is cancelled at the period end (the webhook
    // then flips the plan); without one the switch is immediate.
    if (plan.price <= 0) {
      if (provider === "paddle" && existing?.paddleSubscriptionId && paddleConfigured()) {
        try {
          await getPaddle().subscriptions.cancel(existing.paddleSubscriptionId, {
            effectiveFrom: "next_billing_period",
          })
        } catch {
          // Paddle being unreachable must not block the downgrade.
        }
        await logAudit(userId, "billing.downgrade_scheduled", "subscription", existing.id, {
          planId: plan.id,
          provider,
        })
        return NextResponse.json({
          plan: plan.name,
          pending: true,
          message: "Your plan switches to FREE when the current billing period ends.",
        })
      }

      if (provider === "stripe" && existing?.stripeSubscriptionId && stripeConfigured()) {
        try {
          await getStripe().subscriptions.update(existing.stripeSubscriptionId, {
            cancel_at_period_end: true,
          })
        } catch {
          // Stripe being unreachable must not block the downgrade.
        }
        await logAudit(userId, "billing.downgrade_scheduled", "subscription", existing.id, {
          planId: plan.id,
          provider,
        })
        return NextResponse.json({
          plan: plan.name,
          pending: true,
          message: "Your plan switches to FREE when the current billing period ends.",
        })
      }

      const now = new Date()
      const periodEnd = new Date(now)
      periodEnd.setMonth(periodEnd.getMonth() + 1)
      await db.subscription.upsert({
        where: { userId },
        update: { planId: plan.id, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd },
        create: {
          userId,
          planId: plan.id,
          status: "ACTIVE",
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      })
      await db.user.update({ where: { id: userId }, data: { plan: plan.name } })
      await logAudit(userId, "billing.downgraded", "subscription", undefined, { planId: plan.id })
      return NextResponse.json({ plan: plan.name })
    }

    // Paid plans: hand the user to the configured provider. Nothing is granted
    // here — the webhook is the only path that activates a subscription.
    if (provider === "paddle" && !paddleConfigured()) {
      return NextResponse.json(
        { error: "Paddle is not configured. Set PADDLE_API_KEY." },
        { status: 501 }
      )
    }
    if (provider === "stripe" && !stripeConfigured()) {
      return NextResponse.json(
        { error: "Stripe is not configured. Set STRIPE_SECRET_KEY." },
        { status: 501 }
      )
    }

    let url: string
    try {
      url =
        provider === "paddle"
          ? await createCheckoutUrl({
              userId,
              email: user?.email ?? "",
              planId: plan.id,
              planName: plan.name,
            })
          : await createCheckoutSession({
              userId,
              email: user?.email ?? "",
              planId: plan.id,
              planName: plan.name,
              price: plan.price,
            })
    } catch (err) {
      console.error("checkout session failed", err)
      return NextResponse.json({ error: "Couldn't start checkout" }, { status: 502 })
    }

    await logAudit(userId, "billing.checkout_started", "subscription", undefined, {
      planId: plan.id,
      provider,
    })
    return NextResponse.json({ url, plan: plan.name })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
