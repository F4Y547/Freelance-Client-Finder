import { db } from "@/lib/db"
import { createUser, resetDb } from "./helpers/db"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { consumeDailyQuota, consumeSendQuota } from "@/lib/quota"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

describe("shared credential limiter", () => {
  it("counts per action and subject instead of a global bucket", async () => {
    expect(await consumeCredentialLimit("login", "alice@test.local", 2)).toBe(true)
    expect(await consumeCredentialLimit("login", "alice@test.local", 2)).toBe(true)
    expect(await consumeCredentialLimit("login", "alice@test.local", 2)).toBe(false)
    // A different account keeps its own allowance.
    expect(await consumeCredentialLimit("login", "bob@test.local", 2)).toBe(true)
  })
})

describe("daily plan quotas", () => {
  it("enforces the FREE lead allowance and refunds on failed sends", async () => {
    const user = await createUser("quota@test.local")
    const denied = await consumeDailyQuota(user.id, "lead", 51)
    expect(denied.limit).toBe(50)
    expect(denied.allowed).toBe(false)

    expect(await consumeSendQuota(user.id, "2026-11-29", 2)).toBe(true)
    expect(await consumeSendQuota(user.id, "2026-11-29", 2)).toBe(true)
    expect(await consumeSendQuota(user.id, "2026-11-29", 2)).toBe(false)
    await consumeSendQuota(user.id, "2026-11-29", 2, true)
    expect(await consumeSendQuota(user.id, "2026-11-29", 2)).toBe(true)
  })
})
