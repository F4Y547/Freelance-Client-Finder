import Stripe from "stripe"
import { APP_ORIGIN } from "./site"

/**
 * Stripe wiring kept behind one module so routes never construct the client
 * themselves: the key is read lazily (so builds and tests without billing
 * config never throw) and the instance is reused across requests.
 */

let cached: { key: string; client: Stripe } | null = null

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not configured")
  }
  if (!cached || cached.key !== key) {
    cached = { key, client: new Stripe(key) }
  }
  return cached.client
}

export interface CheckoutRequest {
  userId: string
  email: string
  planId: string
  planName: string
  /** Monthly price in whole dollars, e.g. 29. */
  price: number
}

/**
 * Starts a subscription checkout and returns the hosted URL to redirect to.
 *
 * The price is created inline from the plan row instead of a stored Stripe
 * Price id: the database stays the source of truth for pricing and a fresh
 * deployment works as soon as the keys are set, with no dashboard setup.
 * The plan/user ids travel in metadata so webhook handlers never guess.
 */
export async function createCheckoutSession(req: CheckoutRequest): Promise<string> {
  const stripe = getStripe()

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    client_reference_id: req.userId,
    customer_email: req.email,
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: Math.round(req.price * 100),
          recurring: { interval: "month" },
          product_data: {
            name: `ClientFinder ${req.planName}`,
            metadata: { planId: req.planId },
          },
        },
        quantity: 1,
      },
    ],
    // Carried onto the subscription so renewals/cancellations can resolve the
    // plan without a price-id lookup table.
    subscription_data: {
      metadata: { userId: req.userId, planId: req.planId },
    },
    metadata: { userId: req.userId, planId: req.planId },
    // Expanded so the completed event already carries the period dates and we
    // never need a follow-up API round-trip to record them.
    expand: ["subscription"],
    success_url: `${APP_ORIGIN}/billing?checkout=success`,
    cancel_url: `${APP_ORIGIN}/billing?checkout=cancelled`,
  })

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL")
  }
  return session.url
}
