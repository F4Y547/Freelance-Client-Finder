jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("@/lib/stripe", () => {
  const actual = jest.requireActual("@/lib/stripe")
  return { ...actual, createCheckoutSession: jest.fn(), getStripe: jest.fn() }
})

import { createCheckoutSession, getStripe } from "@/lib/stripe"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getBilling, POST as subscribe } from "@/app/api/billing/route"

const createCheckout = createCheckoutSession as jest.Mock
const stripeClient = getStripe as jest.Mock

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
  delete process.env.BILLING_PROVIDER
  delete process.env.STRIPE_SECRET_KEY
})

function useStripe() {
  process.env.BILLING_PROVIDER = "stripe"
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy_key"
}

const post = (planId: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planId }),
  })

async function signIn() {
  const user = await createUser(`bill-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedPlan(id: string, isActive = true, price = 49) {
  return db.billingPlan.create({
    data: { id, name: id.toUpperCase(), price, interval: "MONTHLY", isActive },
  })
}

describe("billing cannot grant a paid plan without payment", () => {
  it("refuses to subscribe when no payment provider is configured", async () => {
    const user = await signIn()
    const plan = await seedPlan("pro")

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(501)
    expect((await res.json()).error).toMatch(/payment provider/i)

    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).not.toBe("PRO")
  })

  it("still refuses an inactive plan when a provider is configured", async () => {
    const user = await signIn()
    const plan = await seedPlan("retired", false)
    useStripe()

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(404)
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
  })

  it("rejects an unknown plan id", async () => {
    await signIn()
    useStripe()
    expect((await subscribe(post("does-not-exist"))).status).toBe(404)
  })

  it("returns a checkout URL for a paid plan and grants nothing itself", async () => {
    const user = await signIn()
    const plan = await seedPlan("pro")
    useStripe()
    createCheckout.mockResolvedValue("https://checkout.stripe.com/c/pay/cs_test_123")

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.url).toBe("https://checkout.stripe.com/c/pay/cs_test_123")
    expect(body.plan).toBe("PRO")

    // Nothing is active until the webhook says so.
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")

    expect(createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: user.id,
        email: user.email,
        planId: plan.id,
        planName: "PRO",
        price: 49,
      })
    )
  })

  it("records an audit entry for every checkout attempt", async () => {
    const user = await signIn()
    const plan = await seedPlan("pro")
    useStripe()
    createCheckout.mockResolvedValue("https://checkout.stripe.com/c/pay/cs_test_abc")

    await subscribe(post(plan.id))

    const entry = await db.auditLog.findFirst({ where: { userId: user.id } })
    expect(entry?.action).toBe("billing.checkout_started")
    expect(entry?.details).toContain(plan.id)
  })

  it("refuses a paid plan when the provider is named but Stripe has no key", async () => {
    const user = await signIn()
    const plan = await seedPlan("pro")
    process.env.BILLING_PROVIDER = "stripe"

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(501)
    expect((await res.json()).error).toMatch(/stripe is not configured/i)
    expect(createCheckout).not.toHaveBeenCalled()
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
  })

  it("surfaces a Stripe failure without granting the plan", async () => {
    const user = await signIn()
    const plan = await seedPlan("pro")
    useStripe()
    createCheckout.mockRejectedValue(new Error("stripe is down"))

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(502)
    expect((await res.json()).error).toMatch(/couldn't start checkout/i)
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
  })

  it("downgrades to free immediately when no Stripe subscription exists", async () => {
    const user = await signIn()
    const free = await seedPlan("free", true, 0)
    useStripe()

    const res = await subscribe(post(free.id))
    expect(res.status).toBe(200)
    expect((await res.json()).plan).toBe("FREE")

    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.planId).toBe(free.id)
    expect(subscription.status).toBe("ACTIVE")
    expect(subscription.stripeSubscriptionId).toBeNull()
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
    expect(createCheckout).not.toHaveBeenCalled()
  })

  it("schedules the downgrade instead of dropping paid time early", async () => {
    const user = await signIn()
    const pro = await seedPlan("pro")
    const free = await seedPlan("free", true, 0)
    useStripe()

    await db.user.update({ where: { id: user.id }, data: { plan: "PRO" } })
    await db.subscription.create({
      data: {
        userId: user.id,
        planId: pro.id,
        status: "ACTIVE",
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
        stripeSubscriptionId: "sub_will_end_soon",
      },
    })
    const update = jest.fn().mockResolvedValue({})
    stripeClient.mockReturnValue({ subscriptions: { update } })

    const res = await subscribe(post(free.id))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.pending).toBe(true)
    expect(update).toHaveBeenCalledWith("sub_will_end_soon", { cancel_at_period_end: true })

    // Still on the paid plan until Stripe confirms the cancellation.
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("PRO")
    const subscription = await db.subscription.findFirstOrThrow({ where: { userId: user.id } })
    expect(subscription.planId).toBe(pro.id)
    expect(subscription.status).toBe("ACTIVE")
  })
})

describe("billing reads", () => {
  it("lists only active plans and parses their features", async () => {
    await signIn()
    await seedPlan("pro")
    await seedPlan("retired", false)
    await db.billingPlan.update({
      where: { id: "pro" },
      data: { features: JSON.stringify(["Unlimited leads", "Priority support"]) },
    })

    const body = await (await getBilling()).json()
    expect(body.plans).toHaveLength(1)
    expect(body.plans[0].id).toBe("pro")
    expect(body.plans[0].features).toEqual(["Unlimited leads", "Priority support"])
  })

  it("never exposes another user's subscription", async () => {
    const owner = await createUser("bill-owner@test.local")
    const plan = await seedPlan("pro")
    await db.subscription.create({
      data: {
        userId: owner.id,
        planId: plan.id,
        status: "ACTIVE",
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(),
      },
    })
    await signIn()

    const body = await (await getBilling()).json()
    expect(body.subscription).toBeNull()
  })

  it("requires auth", async () => {
    const { setToken } = require("./helpers/db")
    setToken("")
    expect((await getBilling()).status).toBe(401)
    expect((await subscribe(post("pro"))).status).toBe(401)
  })
})
