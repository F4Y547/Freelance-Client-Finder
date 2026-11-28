jest.mock("@/lib/paddle", () => ({
  getPaddle: jest.fn(),
  planNameForPriceId: jest.fn(() => "PRO"),
  paddleConfigured: jest.fn(() => true),
  createCheckoutUrl: jest.fn(),
  priceIdForPlan: jest.fn(),
}))

import { getPaddle } from "@/lib/paddle"
import { db } from "@/lib/db"
import { createUser, resetDb } from "./helpers/db"
import { POST as paddleWebhook } from "@/app/api/webhooks/paddle/route"

const unmarshal = jest.fn()

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
  ;(getPaddle as jest.Mock).mockReturnValue({ webhooks: { unmarshal } })
  process.env.PADDLE_WEBHOOK_SECRET = "pdl_ntfset_test_secret"
})

afterEach(() => {
  delete process.env.PADDLE_WEBHOOK_SECRET
})

function post(body = "{}", signature: string | null = "ts=1;h1=abc") {
  const headers: Record<string, string> = {}
  if (signature) headers["paddle-signature"] = signature
  return paddleWebhook(
    new Request("http://localhost/api/webhooks/paddle", {
      method: "POST",
      headers,
      body,
    })
  )
}

function subscriptionEvent(eventId: string, occurredAt: string, userId: string, email: string) {
  return {
    eventId,
    eventType: "subscription.created",
    occurredAt,
    data: {
      id: "sub_paddle_1",
      customerId: "ctm_paddle_1",
      status: "active",
      createdAt: "2026-11-28T00:00:00.000Z",
      nextBilledAt: "2026-12-28T00:00:00.000Z",
      currentBillingPeriod: {
        startsAt: "2026-11-28T00:00:00.000Z",
        endsAt: "2026-12-28T00:00:00.000Z",
      },
      customData: { userId, email },
      items: [{ priceId: "pri_test_pro" }],
    },
  }
}

async function seedPlan() {
  return db.billingPlan.create({
    data: { id: "pro", name: "PRO", price: 29, interval: "MONTHLY", isActive: true },
  })
}

describe("Paddle webhook", () => {
  it("rejects a request without a signature", async () => {
    const res = await post("{}", null)
    expect(res.status).toBe(400)
    expect(unmarshal).not.toHaveBeenCalled()
  })

  it("activates a subscription and is idempotent on redelivery", async () => {
    const plan = await seedPlan()
    const user = await createUser("paddle-hook@test.local")
    const event = subscriptionEvent(
      "evt_paddle_1",
      "2026-11-28T00:01:00.000Z",
      user.id,
      user.email
    )
    unmarshal.mockResolvedValue(event)

    const res = await post()
    expect(res.status).toBe(200)
    const sub = await db.subscription.findUniqueOrThrow({ where: { userId: user.id } })
    expect(sub.planId).toBe(plan.id)
    expect(sub.paddleSubscriptionId).toBe("sub_paddle_1")
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("PRO")

    const replay = await post()
    expect((await replay.json()).duplicate).toBe(true)
    expect(await db.paddleWebhookEvent.count()).toBe(1)
  })

  it("ignores an older event after a newer one was applied", async () => {
    await seedPlan()
    const user = await createUser("paddle-old@test.local")
    unmarshal.mockResolvedValueOnce(
      subscriptionEvent("evt_new", "2026-11-28T00:02:00.000Z", user.id, user.email)
    )
    await post()
    unmarshal.mockResolvedValueOnce(
      subscriptionEvent("evt_old", "2026-11-28T00:01:00.000Z", user.id, user.email)
    )
    await post()

    const sub = await db.subscription.findUniqueOrThrow({ where: { userId: user.id } })
    expect(sub.lastEventAt?.toISOString()).toBe("2026-11-28T00:02:00.000Z")
  })
})
