jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: jest.fn() },
}))

import nodemailer from "nodemailer"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { POST as createAccount } from "@/app/api/email-accounts/route"
import { POST as testSend } from "@/app/api/email-accounts/[id]/test/route"
import { accountSmtpSettings, decryptSecret, encryptSecret } from "@/lib/smtp"

const createTransport = nodemailer.createTransport as jest.Mock
const byId = (id: string) => ({ params: Promise.resolve({ id }) })

const SMTP_PAYLOAD = {
  provider: "SMTP",
  email: "me@corp.test",
  host: "smtp.corp.test",
  port: 587,
  secure: false,
  user: "me@corp.test",
  pass: "hunter2-app-password",
}

function postSmtp(body: unknown) {
  return createAccount(
    new Request("http://localhost/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  )
}

async function signIn() {
  const user = await createUser(`smtp-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
})

afterAll(async () => {
  await db.$disconnect()
})

describe("SMTP mailboxes connect for real", () => {
  it("saves the mailbox only after the server answers", async () => {
    const verify = jest.fn().mockResolvedValue(true)
    createTransport.mockReturnValue({ verify, sendMail: jest.fn() })
    await signIn()

    const res = await postSmtp(SMTP_PAYLOAD)
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.account).toMatchObject({
      provider: "SMTP",
      email: "me@corp.test",
      smtpHost: "smtp.corp.test",
      smtpPort: 587,
      isDefault: true,
    })

    const raw = JSON.stringify(body)
    expect(raw).not.toContain(SMTP_PAYLOAD.pass)
    expect(raw).not.toContain("smtpPassEnc")

    const row = await db.emailAccount.findFirstOrThrow({ where: { email: "me@corp.test" } })
    expect(row.smtpPassEnc).toBeTruthy()
    expect(row.smtpPassEnc).not.toContain(SMTP_PAYLOAD.pass)
    expect(decryptSecret(row.smtpPassEnc!)).toBe(SMTP_PAYLOAD.pass)

    expect(verify).toHaveBeenCalled()
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.corp.test",
        port: 587,
        secure: false,
        auth: { user: "me@corp.test", pass: "hunter2-app-password" },
      })
    )
  })

  it("refuses to save when the handshake fails", async () => {
    createTransport.mockReturnValue({
      verify: jest.fn().mockRejectedValue(new Error("535 auth rejected")),
      sendMail: jest.fn(),
    })
    await signIn()

    const res = await postSmtp(SMTP_PAYLOAD)
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/couldn't reach that smtp server/i)
    expect(await db.emailAccount.count()).toBe(0)
  })

  it("rejects an unusable server address before dialling", async () => {
    createTransport.mockReturnValue({ verify: jest.fn(), sendMail: jest.fn() })
    await signIn()

    const res = await postSmtp({ ...SMTP_PAYLOAD, host: "https://evil.test/path" })
    expect(res.status).toBe(400)
    expect(createTransport).not.toHaveBeenCalled()
    expect(await db.emailAccount.count()).toBe(0)
  })

  it("rejects a port outside the valid range", async () => {
    await signIn()
    const res = await postSmtp({ ...SMTP_PAYLOAD, port: 70000 })
    expect(res.status).toBe(400)
    expect(await db.emailAccount.count()).toBe(0)
  })

  it("does not connect the same mailbox twice", async () => {
    createTransport.mockReturnValue({ verify: jest.fn().mockResolvedValue(true), sendMail: jest.fn() })
    await signIn()

    expect((await postSmtp(SMTP_PAYLOAD)).status).toBe(200)
    const second = await postSmtp(SMTP_PAYLOAD)
    expect(second.status).toBe(409)
    expect(await db.emailAccount.count()).toBe(1)
  })

  it("requires auth before anything is dialled", async () => {
    createTransport.mockReturnValue({ verify: jest.fn(), sendMail: jest.fn() })
    const { setToken } = require("./helpers/db")
    setToken("")

    expect((await postSmtp(SMTP_PAYLOAD)).status).toBe(401)
    expect(createTransport).not.toHaveBeenCalled()
    expect(await db.emailAccount.count()).toBe(0)
  })

  it("keeps Gmail and Outlook on the honest 501 path", async () => {
    await signIn()
    expect((await postSmtp({ provider: "GMAIL" })).status).toBe(501)
    expect(await db.emailAccount.count()).toBe(0)
  })
})

describe("the password is sealed at rest", () => {
  it("round-trips through AES-GCM", () => {
    expect(decryptSecret(encryptSecret("app-password"))).toBe("app-password")
  })

  it("cannot be opened under a different key", () => {
    const stored = encryptSecret("app-password")
    const previous = process.env.APP_SECRET
    process.env.APP_SECRET = "a-different-deployment-secret"
    try {
      expect(() => decryptSecret(stored)).toThrow()
    } finally {
      if (previous === undefined) delete process.env.APP_SECRET
      else process.env.APP_SECRET = previous
    }
  })

  it("falls back to no settings rather than sending unencrypted", () => {
    const stored = encryptSecret("app-password")
    const previous = process.env.APP_SECRET
    process.env.APP_SECRET = "a-different-deployment-secret"
    try {
      expect(
        accountSmtpSettings({
          smtpHost: "smtp.corp.test",
          smtpPort: 587,
          smtpSecure: true,
          smtpUser: "me@corp.test",
          smtpPassEnc: stored,
        })
      ).toBeNull()
    } finally {
      if (previous === undefined) delete process.env.APP_SECRET
      else process.env.APP_SECRET = previous
    }
  })
})

describe("the test-send button proves the mailbox", () => {
  async function seedSmtpAccount(userId: string, email = "owner@corp.test") {
    return db.emailAccount.create({
      data: {
        userId,
        provider: "SMTP",
        email,
        smtpHost: "smtp.corp.test",
        smtpPort: 465,
        smtpSecure: true,
        smtpUser: email,
        smtpPassEnc: encryptSecret("hunter2-app-password"),
        isActive: true,
        isDefault: true,
      },
    })
  }

  it("sends a self-addressed message through the account", async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: "test-123" })
    createTransport.mockReturnValue({ verify: jest.fn(), sendMail })
    const user = await signIn()
    const account = await seedSmtpAccount(user.id)

    const res = await testSend(new Request("http://localhost/api"), byId(account.id))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, messageId: "test-123" })
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "owner@corp.test", from: "owner@corp.test" })
    )
  })

  it("surfaces a provider failure instead of claiming success", async () => {
    createTransport.mockReturnValue({
      verify: jest.fn(),
      sendMail: jest.fn().mockRejectedValue(new Error("Connection closed")),
    })
    const user = await signIn()
    const account = await seedSmtpAccount(user.id)

    const res = await testSend(new Request("http://localhost/api"), byId(account.id))
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/connection closed/i)
  })

  it("will not test another user's mailbox", async () => {
    const owner = await createUser("other-owner@corp.test")
    const account = await seedSmtpAccount(owner.id)
    await signIn()

    const res = await testSend(new Request("http://localhost/api"), byId(account.id))
    expect(res.status).toBe(404)
    expect(createTransport).not.toHaveBeenCalled()
  })

  it("refuses an account with no SMTP settings", async () => {
    const user = await signIn()
    const account = await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "legacy@corp.test", isActive: true },
    })

    const res = await testSend(new Request("http://localhost/api"), byId(account.id))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/no smtp settings/i)
  })
})
