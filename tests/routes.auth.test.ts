import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { resetDb } from "./helpers/db"
import { POST as register } from "@/app/api/auth/register/route"
import { POST as login } from "@/app/api/auth/login/route"
import { POST as requestReset } from "@/app/api/auth/reset-password/route"

const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const PASSWORD = "CorrectHorse1!"

async function seedUser(email: string) {
  return db.user.create({
    data: { name: "Legacy", email, passwordHash: await bcrypt.hash(PASSWORD, 4) },
  })
}

beforeEach(async () => {
  await resetDb()
})

afterAll(async () => {
  await db.$disconnect()
})

describe("email identity normalization", () => {
  it("stores registration emails lowercased", async () => {
    const res = await register(post({ name: "Mixed", email: "  Admin@Example.COM ", password: PASSWORD }))
    expect(res.status).toBe(201)

    const user = await db.user.findFirstOrThrow({ where: { name: "Mixed" } })
    expect(user.email).toBe("admin@example.com")
  })

  it("rejects a second account that differs only by email case", async () => {
    expect(
      (await register(post({ name: "First", email: "dup@example.com", password: PASSWORD }))).status
    ).toBe(201)

    const second = await register(post({ name: "Second", email: "DUP@Example.com", password: PASSWORD }))
    // Enumeration-safe: the response is identical to a fresh registration.
    expect(second.status).toBe(201)
    expect(await db.user.count({ where: { email: { endsWith: "example.com" } } })).toBe(1)
  })

  it("logs in regardless of the case the user types", async () => {
    await seedUser("casey@example.com")

    for (const attempt of ["casey@example.com", "Casey@Example.com", "CASEY@EXAMPLE.COM"]) {
      const res = await login(post({ email: attempt, password: PASSWORD }))
      expect(res.status).toBe(200)
      expect(res.headers.get("set-cookie")).toMatch(/token=/)
    }
  })

  it("still finds a legacy mixed-case row and normalizes it in place", async () => {
    const legacy = await seedUser("Legacy.User@Example.COM")

    const res = await login(post({ email: "legacy.user@example.com", password: PASSWORD }))
    expect(res.status).toBe(200)

    const healed = await db.user.findUniqueOrThrow({ where: { id: legacy.id } })
    expect(healed.email).toBe("legacy.user@example.com")
  })

  it("resolves the account for a password reset sent with mixed case", async () => {
    process.env.EXPOSE_RESET_TOKEN = "true"
    try {
      await seedUser("resetme@example.com")

      const res = await requestReset(post({ email: "ResetMe@Example.com" }))
      expect(res.status).toBe(200)
      expect((await res.json()).resetToken).toEqual(expect.any(String))
    } finally {
      delete process.env.EXPOSE_RESET_TOKEN
    }
  })

  it("does not leak whether an account exists", async () => {
    const res = await requestReset(post({ email: "nobody@example.com" }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.resetToken).toBeUndefined()
    expect(body.message).toMatch(/if an account exists/i)
  })
})
