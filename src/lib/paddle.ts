import {
  Environment,
  LogLevel,
  Paddle,
  type PaddleOptions,
} from "@paddle/paddle-node-sdk"
import { APP_ORIGIN } from "./site"

/**
 * Server-side Paddle access. The API key is read lazily so builds and tests
 * without billing configuration never throw, and the instance is reused.
 */
let cached: { key: string; client: Paddle } | null = null

export function paddleConfigured(): boolean {
  return Boolean(process.env.PADDLE_API_KEY)
}

export function getPaddle(): Paddle {
  const key = process.env.PADDLE_API_KEY
  if (!key) throw new Error("PADDLE_API_KEY is not configured")
  if (!cached || cached.key !== key) {
    const options: PaddleOptions = {
      environment:
        process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox"
          ? Environment.sandbox
          : Environment.production,
      logLevel: LogLevel.error,
    }
    cached = { key, client: new Paddle(key, options) }
  }
  return cached.client
}

/** Live price ids are env-driven so catalog changes need no redeploy. */
export function priceIdForPlan(planName: string): string | undefined {
  const map: Record<string, string | undefined> = {
    PRO: process.env.PADDLE_PRO_PRICE_ID,
    BUSINESS: process.env.PADDLE_BUSINESS_PRICE_ID,
  }
  return map[planName.toUpperCase()]
}

/** Reverse lookup used by the webhook to map a Paddle price to an app plan. */
export function planNameForPriceId(priceId: string): string | null {
  if (priceId && priceId === process.env.PADDLE_PRO_PRICE_ID) return "PRO"
  if (priceId && priceId === process.env.PADDLE_BUSINESS_PRICE_ID) return "BUSINESS"
  return null
}

export async function createCheckoutUrl({
  userId,
  email,
  planId,
  planName,
}: {
  userId: string
  email: string
  planId: string
  planName: string
}): Promise<string> {
  const priceId = priceIdForPlan(planName)
  if (!priceId) {
    throw new Error(`No Paddle price is configured for plan ${planName}`)
  }

  const transaction = await getPaddle().transactions.create({
    items: [{ priceId, quantity: 1 }],
    collectionMode: "automatic",
    customData: { userId, email, planId },
    checkout: { url: `${APP_ORIGIN}/billing` },
  })

  const url = (transaction as unknown as { checkout?: { url?: string } }).checkout?.url
  if (!url) throw new Error("Paddle did not return a checkout URL")
  return url
}
