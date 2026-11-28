jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("@/lib/paddle", () => ({
  createCheckoutUrl: jest.fn(),
  getPaddle: jest.fn(),
  paddleConfigured: jest.fn(() => true),
  priceIdForPlan: jest.fn(),
  planNameForPriceId: jest.fn(),
}))

import { createCheckoutUrl } from "@/lib/paddle"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as subscribe } from "@/app/api/billing/route"

const createCheckout = createCheckoutUrl as jest.Mock

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
  process.env.BILLING_PROVIDER = "paddle"
  delete process.env.STRIPE_SECRET_KEY
})

afterEach(() => {
  delete process.env.BILLING_PROVIDER
})

const post = (planId: string) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planId }),
  })

async function signIn() {
  const user = await createUser(`paddle-bill-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

describe("Paddle billing", () => {
  it("returns a Paddle checkout URL without granting a plan", async () => {
    const user = await signIn()
    const plan = await db.billingPlan.create({
      data: { id: "pro", name: "PRO", price: 29, interval: "MONTHLY", isActive: true },
    })
    createCheckout.mockResolvedValue("https://clientfinder.online/billing?_ptxn=txn_1")

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(200)
    expect((await res.json()).url).toContain("_ptxn=")
    expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).plan).toBe("FREE")
    expect(createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id, email: user.email, planName: "PRO" })
    )
  })

  it("refuses paid checkout when no Paddle API key is configured", async () => {
    await signIn()
    const plan = await db.billingPlan.create({
      data: { id: "pro", name: "PRO", price: 29, interval: "MONTHLY", isActive: true },
    })
    const configured = require("@/lib/paddle").paddleConfigured as jest.Mock
    configured.mockReturnValue(false)

    const res = await subscribe(post(plan.id))
    expect(res.status).toBe(501)
    expect(createCheckout).not.toHaveBeenCalled()
  })
})
