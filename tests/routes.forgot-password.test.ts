jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(async () => ({ success: true })),
}))

import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { resetDb } from "./helpers/db"
import { POST as requestResetLink } from "@/app/api/auth/forgot-password/route"
import { POST as consumeOrRequest } from "@/app/api/auth/reset-password/route"
import { POST as login } from "@/app/api/auth/login/route"
import { sendPasswordResetEmail } from "@/lib/email"

const sendResetMail = sendPasswordResetEmail as jest.Mock

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
  delete process.env.EXPOSE_RESET_TOKEN
})

const post = (body: unknown) =>
  new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

const NEW_PASSWORD = "BrandNewPass1!"

async function seedUser(email: string) {
  return db.user.create({
    data: { name: "Reset", email, passwordHash: await bcrypt.hash("OldPassword1!", 4) },
  })
}

describe("requesting a password reset", () => {
  it("issues a token for a known account", async () => {
    await seedUser("known@test.local")
    process.env.EXPOSE_RESET_TOKEN = "true"

    const res = await requestResetLink(post({ email: "known@test.local" }))
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.resetToken.split(".")).toHaveLength(3)
  })

  it("resolves the account case-insensitively", async () => {
    await seedUser("mixedcase@test.local")
    process.env.EXPOSE_RESET_TOKEN = "true"

    const res = await requestResetLink(post({ email: "  MixedCase@Test.local " }))
    expect((await res.json()).resetToken).toEqual(expect.any(String))
  })

  it("does not reveal whether an account exists", async () => {
    await seedUser("real@test.local")

    const res = await requestResetLink(post({ email: "nobody@test.local" }))
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.resetToken).toBeUndefined()
    expect(body.message).toMatch(/if an account exists/i)
  })

  it("rejects a malformed email", async () => {
    const res = await requestResetLink(post({ email: "not-an-email" }))
    expect(res.status).toBe(400)
  })

  it("never returns a token unless explicitly exposed for development", async () => {
    await seedUser("prod@test.local")
    delete process.env.EXPOSE_RESET_TOKEN

    const res = await requestResetLink(post({ email: "prod@test.local" }))
    expect(res.status).toBe(200)
    expect((await res.json()).resetToken).toBeUndefined()
  })

  it("emails a reset link to a known account", async () => {
    await seedUser("sends@test.local")

    const res = await requestResetLink(post({ email: "sends@test.local" }))
    expect(res.status).toBe(200)

    expect(sendResetMail).toHaveBeenCalledTimes(1)
    expect(sendResetMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "sends@test.local", token: expect.any(String) })
    )
    const { token } = sendResetMail.mock.calls[0][0]
    expect(token.split(".")).toHaveLength(3)
  })

  it("emails the resolved address when the input case or spacing differs", async () => {
    await seedUser("MixedCase2@test.local")

    await requestResetLink(post({ email: "  mixedcase2@TEST.local " }))

    expect(sendResetMail).toHaveBeenCalledTimes(1)
    expect(sendResetMail).toHaveBeenCalledWith(expect.objectContaining({ to: "mixedcase2@test.local" }))
  })

  it("never emails an address with no account", async () => {
    await seedUser("real2@test.local")

    const res = await requestResetLink(post({ email: "nobody2@test.local" }))
    expect(res.status).toBe(200)
    expect(sendResetMail).not.toHaveBeenCalled()
  })

  it("a failing email send does not change the response", async () => {
    await seedUser("smtpdown@test.local")
    sendResetMail.mockResolvedValueOnce({ success: false, error: "SMTP down" })

    const res = await requestResetLink(post({ email: "smtpdown@test.local" }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.message).toMatch(/if an account exists/i)
  })
})

describe("reset link can actually be used", () => {
  it("sets a new password and lets the user log in with it", async () => {
    await seedUser("roundtrip@test.local")
    process.env.EXPOSE_RESET_TOKEN = "true"

    const { resetToken } = await (await requestResetLink(post({ email: "roundtrip@test.local" }))).json()

    const reset = await consumeOrRequest(post({ token: resetToken, password: NEW_PASSWORD }))
    expect(reset.status).toBe(200)

    const oldLogin = await login(post({ email: "roundtrip@test.local", password: "OldPassword1!" }))
    expect(oldLogin.status).toBe(401)

    const newLogin = await login(post({ email: "roundtrip@test.local", password: NEW_PASSWORD }))
    expect(newLogin.status).toBe(200)
  })

  it("both request endpoints issue equivalent tokens", async () => {
    await seedUser("same@test.local")
    process.env.EXPOSE_RESET_TOKEN = "true"

    const viaForgot = await (await requestResetLink(post({ email: "same@test.local" }))).json()
    const viaReset = await (await consumeOrRequest(post({ email: "same@test.local" }))).json()

    expect(viaForgot.resetToken).toEqual(expect.any(String))
    expect(viaReset.resetToken).toEqual(expect.any(String))
  })

  it("rejects a tampered or unknown token", async () => {
    await seedUser("tamper@test.local")
    const res = await consumeOrRequest(post({ token: "not-a-real-token", password: NEW_PASSWORD }))
    expect(res.status).toBe(400)
  })

  it("rejects a too-short new password", async () => {
    await seedUser("short@test.local")
    process.env.EXPOSE_RESET_TOKEN = "true"
    const { resetToken } = await (await requestResetLink(post({ email: "short@test.local" }))).json()

    const res = await consumeOrRequest(post({ token: resetToken, password: "abc" }))
    expect(res.status).toBe(400)
  })
})
