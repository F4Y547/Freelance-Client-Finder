import Stripe from "stripe"
import { db } from "@/lib/db"
import { createUser, resetDb } from "./helpers/db"
import { POST as stripeWebhook } from "@/app/api/webhooks/stripe/route"

const WEBHOOK_SECRET = "whsec_test_secret"
const API_KEY = "sk_test_dummy_key"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET
  process.env.STRIPE_SECRET_KEY = API_KEY
})

afterEach(() => {
  delete process.env.STRIPE_WEBHOOK_SECRET
  delete process.env.STRIPE_SECRET_KEY
})

function post(payload: unknown, opts: { signature?: string | null } = {}) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload)
  const signature =
    opts.signature === null
      ? null
      : opts.signature ??
        Stripe.webhooks.generateTestHeaderString({ payload: body, secret: WEBHOOK_SECRET })
  return stripeWebhook(
    new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      headers: signature ? { "stripe-signature": signature } : {},
      body,
    })
  )
}

async function seedPlan(id: string) {
  return db.billingPlan.create({
    data: { id, name: id.toUpperCase(), price: 49, interval: "MONTHLY", isActive: true },
  })
}

function checkoutCompletedEvent(opts: {
  userId: string
  planId: string
  subscriptionId?: string
  customerId?: string
  periodStart?: number
  periodEnd?: number
  status?: string
  paymentStatus?: string
}) {
  const subscriptionId = opts.subscriptionId ?? "sub_live_1"
  const customerId = opts.customerId ?? "cus_live_1"
  return {
    id: "evt_test_1",
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        payment_status: opts.paymentStatus ?? "paid",
        client_reference_id: opts.userId,
        customer: customerId,
        subscription: {
          id: subscriptionId,
          object: "subscription",
          status: opts.status ?? "active",
          cancel_at: null,
          customer: customerId,
          metadata: { userId: opts.userId, planId: opts.planId },
          items: {
            object: "list",
            data: [
              {
                id: "si_1",
                object: "subscription_item",
                current_period_start: opts.periodStart ?? 1760000000,
                current_period_end: opts.periodEnd ?? 1762592000,
                price: { id: "price_1", object: "price" },
              },
            ],
          },
        },
        metadata: { userId: opts.userId, planId: opts.planId },
      },
    },
  }
}

describe("stripe webhook authentication", () => {
  it("is unavailable until the webhook secret is configured", async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET
    const res = await post({ type: "checkout.session.completed" })
    expect(res.status).toBe(503)
  })

  it("rejects a request with no signature", async () => {
    const res = await post({ type: "checkout.session.completed" }, { signature: null })
    expect(res.status).toBe(401)
    expect((await res.json()).error).toMatch(/missing stripe-signature/i)
  })

  it("rejects a body that does not match the signature", async () => {
    const payload = JSON.stringify({ type: "checkout.session.completed" })
    const foreign = Stripe.webhooks.generateTestHeaderString({
      payload: payload,
      secret: "whsec_somewhere_else",
    })
    const res = await post(`${payload} `, { signature: foreign })
    expect(res.status).toBe(401)
    expect((await res.json()).error).toMatch(/invalid webhook signature/i)
  })

  it("rejects a payload signed with another secret", async () => {
    const user = await createUser("sig-mismatch@test.local")
    const plan = await seedPlan("pro")
    const payload = JSON.stringify(checkoutCompletedEvent({ userId: user.id, planId: plan.id }))
    const foreign = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_not_ours",
    })
    const res = await post(payload, { signature: foreign })
    expect(res.status).toBe(401)
    expect(await db.subscription.count()).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
  })
})

describe("a completed checkout activates the plan", () => {
  it("grants the plan with the Stripe period and ids recorded", async () => {
    const user = await createUser("buyer@test.local")
    const plan = await seedPlan("pro")

    const res = await post(
      checkoutCompletedEvent({
        userId: user.id,
        planId: plan.id,
        periodStart: 1760000000,
        periodEnd: 1762592000,
      })
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true })

    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("PRO")
    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.planId).toBe(plan.id)
    expect(subscription.status).toBe("ACTIVE")
    expect(subscription.stripeSubscriptionId).toBe("sub_live_1")
    expect(subscription.stripeCustomerId).toBe("cus_live_1")
    expect(subscription.currentPeriodEnd).toEqual(new Date(1762592000 * 1000))

    const audit = await db.auditLog.findFirst({ where: { userId: user.id } })
    expect(audit?.action).toBe("billing.checkout_completed")
  })

  it("does not grant the plan when the checkout is unpaid or incomplete", async () => {
    const user = await createUser("unpaid-buyer@test.local")
    const plan = await seedPlan("pro")

    const res = await post(
      checkoutCompletedEvent({
        userId: user.id,
        planId: plan.id,
        paymentStatus: "unpaid",
        status: "incomplete",
      })
    )
    expect(res.status).toBe(200)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.status).toBe("PAST_DUE")
  })

  it("ignores a checkout for a plan that is no longer active", async () => {
    const user = await createUser("late-buyer@test.local")
    const plan = await db.billingPlan.create({
      data: { id: "retired", name: "RETIRED", price: 49, interval: "MONTHLY", isActive: false },
    })

    const res = await post(checkoutCompletedEvent({ userId: user.id, planId: plan.id }))
    expect(res.status).toBe(200)
    expect(await db.subscription.count()).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
  })

  it("ignores a checkout that carries no plan metadata", async () => {
    const user = await createUser("anon-buyer@test.local")
    const event = checkoutCompletedEvent({ userId: user.id, planId: "pro" })
    // undefined keys disappear from the JSON payload, exactly like an event
    // Stripe sent without metadata.
    const stripped = {
      ...event,
      data: {
        object: {
          ...event.data.object,
          metadata: undefined,
          subscription: { ...event.data.object.subscription, metadata: undefined },
        },
      },
    }

    const res = await post(stripped)
    expect(res.status).toBe(200)
    expect(await db.subscription.count()).toBe(0)
  })
})

describe("renewals and cancellations stay in sync", () => {
  async function seedActiveSubscription(userId: string, planId: string, subId = "sub_live_1") {
    return db.subscription.create({
      data: {
        userId,
        planId,
        status: "ACTIVE",
        currentPeriodStart: new Date(1760000000 * 1000),
        currentPeriodEnd: new Date(1762592000 * 1000),
        stripeCustomerId: "cus_live_1",
        stripeSubscriptionId: subId,
      },
    })
  }

  function subscriptionEvent(type: string, sub: Record<string, unknown>) {
    return { id: "evt_test_2", object: "event", type, data: { object: sub } }
  }

  it("extends the period on renewal", async () => {
    const user = await createUser("renewing@test.local")
    const plan = await seedPlan("pro")
    await seedActiveSubscription(user.id, plan.id)

    const res = await post(
      subscriptionEvent("customer.subscription.updated", {
        id: "sub_live_1",
        object: "subscription",
        status: "active",
        cancel_at: null,
        customer: "cus_live_1",
        metadata: { planId: plan.id, userId: user.id },
        items: {
          object: "list",
          data: [
            {
              id: "si_1",
              object: "subscription_item",
              current_period_start: 1762592000,
              current_period_end: 1765184000,
            },
          ],
        },
      })
    )
    expect(res.status).toBe(200)

    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.currentPeriodEnd).toEqual(new Date(1765184000 * 1000))
    expect(subscription.status).toBe("ACTIVE")
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("PRO")
  })

  it("follows a plan change carried in the subscription metadata", async () => {
    const user = await createUser("upgrader@test.local")
    const pro = await seedPlan("pro")
    const business = await seedPlan("business")
    await seedActiveSubscription(user.id, pro.id)

    await post(
      subscriptionEvent("customer.subscription.updated", {
        id: "sub_live_1",
        object: "subscription",
        status: "active",
        cancel_at: null,
        customer: "cus_live_1",
        metadata: { planId: business.id, userId: user.id },
        items: { object: "list", data: [{ id: "si_1", object: "subscription_item" }] },
      })
    )

    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.planId).toBe(business.id)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("BUSINESS")
  })

  it("downgrades to FREE when the subscription ends", async () => {
    const user = await createUser("churned@test.local")
    const plan = await seedPlan("pro")
    await seedActiveSubscription(user.id, plan.id)

    const res = await post(
      subscriptionEvent("customer.subscription.deleted", {
        id: "sub_live_1",
        object: "subscription",
        status: "canceled",
        customer: "cus_live_1",
        metadata: { planId: plan.id, userId: user.id },
        items: { object: "list", data: [] },
      })
    )
    expect(res.status).toBe(200)

    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.status).toBe("CANCELED")
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
    expect(
      (await db.auditLog.findFirst({ where: { userId: user.id, action: "billing.canceled" } }))
    ).not.toBeNull()
  })

  it("marks a failed payment without touching an unknown subscription", async () => {
    const res = await post(
      subscriptionEvent("customer.subscription.updated", {
        id: "sub_not_ours",
        object: "subscription",
        status: "past_due",
        customer: "cus_9",
        items: { object: "list", data: [] },
      })
    )
    expect(res.status).toBe(200)
    expect(await db.subscription.count()).toBe(0)
  })

  it("acknowledges events it does not handle", async () => {
    const res = await post({ id: "evt_3", object: "event", type: "invoice.paid", data: { object: {} } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true })
  })
})
