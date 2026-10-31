jest.mock("@/lib/smtp", () => ({
  __esModule: true,
  accountSmtpSettings: jest.fn(() => ({ host: "smtp.test", port: 465, secure: true, user: "u", pass: "p" })),
  globalSmtpSettings: jest.fn(() => null),
  createSmtpTransport: jest.fn(),
}))

import { createSmtpTransport } from "@/lib/smtp"
import { db } from "@/lib/db"
import { sendEmail } from "@/lib/email"
import { unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "@/lib/unsubscribe"
import { createUser, resetDb } from "./helpers/db"
import { POST as unsubscribe } from "@/app/api/unsubscribe/route"

const sendMail = jest.fn().mockResolvedValue({ messageId: "m-1" })
const transport = createSmtpTransport as jest.Mock

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  jest.clearAllMocks()
  transport.mockReturnValue({ sendMail })
  sendMail.mockResolvedValue({ messageId: "m-1" })
})

const post = (url: string) =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click",
  })

async function leadFixture(email: string, userId: string) {
  const provider = await db.businessProvider.upsert({
    where: { id: "unsub-provider" },
    update: {},
    create: { id: "unsub-provider", name: "Directory" },
  })
  const business = await db.business.create({
    data: { name: "Fixture Co", email, providerId: provider.id, providerBusinessId: `u-${email}` },
  })
  const lead = await db.lead.create({ data: { userId, businessId: business.id } })
  const outreach = await db.outreach.create({
    data: { leadId: lead.id, subject: "Hi", body: "Hello there", status: "DRAFT" },
  })
  return { lead, outreach }
}

describe("unsubscribe tokens", () => {
  it("round-trips and normalises the address", async () => {
    const user = await createUser("token-roundtrip@test.local")
    const token = unsubscribeToken(user.id, "  Buyer@Prospect.TEST ")
    expect(verifyUnsubscribeToken(token)).toEqual({
      userId: user.id,
      email: "buyer@prospect.test",
    })
  })

  it("refuses tampered or malformed tokens", () => {
    expect(verifyUnsubscribeToken(null)).toBeNull()
    expect(verifyUnsubscribeToken("")).toBeNull()
    expect(verifyUnsubscribeToken("garbage")).toBeNull()
    expect(verifyUnsubscribeToken("a.b.c")).toBeNull()

    const good = unsubscribeToken("user_1", "a@b.test")
    const [payload, sig] = good.split(".")
    expect(verifyUnsubscribeToken(`${payload}.${sig.slice(0, -1)}x`)).toBeNull()
    expect(verifyUnsubscribeToken(`someoneelse.${sig}`)).toBeNull()
  })

  it("builds a link on the configured app base url", async () => {
    const user = await createUser("token-url@test.local")
    const url = unsubscribeUrl(user.id, "x@y.test")
    expect(url).toContain("/unsubscribe?token=")
    const token = decodeURIComponent(url.split("token=")[1])
    expect(verifyUnsubscribeToken(token)?.userId).toBe(user.id)
  })
})

describe("POST /api/unsubscribe", () => {
  it("rejects a missing or invalid token", async () => {
    expect((await unsubscribe(post("http://localhost/api/unsubscribe"))).status).toBe(400)
    const bad = await unsubscribe(post("http://localhost/api/unsubscribe?token=nope.nothing"))
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toMatch(/invalid unsubscribe link/i)
  })

  it("suppresses the address and cancels pending follow-ups", async () => {
    const user = await createUser("unsub-owner@test.local")
    const { lead } = await leadFixture("stop@prospect.test", user.id)
    const followUp = await db.followUp.create({
      data: { leadId: lead.id, scheduledAt: new Date(Date.now() + 86_400_000) },
    })

    const res = await unsubscribe(
      post(`http://localhost/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken(user.id, "stop@prospect.test"))}`)
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })

    const suppression = await db.suppressionList.findUniqueOrThrow({
      where: { userId_email: { userId: user.id, email: "stop@prospect.test" } },
    })
    expect(suppression.reason).toBe("unsubscribe")
    expect(suppression.source).toBe("link")

    expect((await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })).status).toBe(
      "CANCELLED"
    )

    const audit = await db.auditLog.findFirst({ where: { userId: user.id } })
    expect(audit?.action).toBe("email.unsubscribed")
  })

  it("is idempotent and keeps a prior bounce reason", async () => {
    const user = await createUser("unsub-twice@test.local")
    await db.suppressionList.create({
      data: { userId: user.id, email: "bounced@prospect.test", reason: "hard bounce", source: "webhook" },
    })
    const url = `http://localhost/api/unsubscribe?token=${encodeURIComponent(
      unsubscribeToken(user.id, "bounced@prospect.test")
    )}`

    expect((await unsubscribe(post(url))).status).toBe(200)
    expect((await unsubscribe(post(url))).status).toBe(200)

    expect(await db.suppressionList.count({ where: { userId: user.id } })).toBe(1)
    const row = await db.suppressionList.findUniqueOrThrow({
      where: { userId_email: { userId: user.id, email: "bounced@prospect.test" } },
    })
    expect(row.reason).toBe("hard bounce")
  })

  it("only touches the sender's own leads", async () => {
    const owner = await createUser("unsub-victim@test.local")
    const other = await createUser("unsub-attacker@test.local")
    const { lead } = await leadFixture("shared@prospect.test", owner.id)
    const followUp = await db.followUp.create({
      data: { leadId: lead.id, scheduledAt: new Date(Date.now() + 86_400_000) },
    })

    // A token minted for a different sender must not suppress anyone else's list
    // or cancel another account's work.
    const res = await unsubscribe(
      post(`http://localhost/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken(other.id, "shared@prospect.test"))}`)
    )
    expect(res.status).toBe(200)
    expect(await db.suppressionList.count({ where: { userId: owner.id } })).toBe(0)
    expect(await db.suppressionList.count({ where: { userId: other.id } })).toBe(1)
    expect((await db.followUp.findUniqueOrThrow({ where: { id: followUp.id } })).status).toBe(
      "PENDING"
    )
  })
})

describe("outreach email carries an unsubscribe", () => {
  it("appends the footer and the RFC 8058 headers, and the link works", async () => {
    const user = await createUser("unsub-sender@test.local")
    await db.emailAccount.create({
      data: {
        userId: user.id,
        provider: "SMTP",
        email: "sender@freelancer.test",
        isActive: true,
        isDefault: true,
        smtpHost: "smtp.test",
        smtpPort: 465,
        smtpUser: "sender@freelancer.test",
        smtpPassEnc: "v1:dXNlcg==:dGFn:cGF5",
      },
    })
    const { outreach } = await leadFixture("recipient@prospect.test", user.id)

    const result = await sendEmail({
      userId: user.id,
      to: "recipient@prospect.test",
      subject: "Quick question",
      body: "Hello,\n\nAre you available for a project?",
      outreachId: outreach.id,
      fromEmail: "sender@freelancer.test",
      provider: "SMTP",
    })
    expect(result.success).toBe(true)

    const sent = sendMail.mock.calls[0][0]
    expect(sent.text).toContain("unsubscribe: http")
    expect(sent.text).toContain("/unsubscribe?token=")
    expect(sent.text.startsWith("Hello,\n\nAre you available")).toBe(true)
    expect(sent.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
    expect(sent.headers["List-Unsubscribe"]).toMatch(/^<https?:\/\/.+\/unsubscribe\?token=[^>]+>$/)

    // The header link itself is the one mail providers will POST.
    const headerUrl = sent.headers["List-Unsubscribe"].slice(1, -1)
    const token = decodeURIComponent(new URL(headerUrl).searchParams.get("token") || "")
    expect(verifyUnsubscribeToken(token)?.email).toBe("recipient@prospect.test")

    const res = await unsubscribe(post(`http://localhost/api/unsubscribe?token=${encodeURIComponent(token)}`))
    expect(res.status).toBe(200)
    expect(
      await db.suppressionList.count({
        where: { userId: user.id, email: "recipient@prospect.test" },
      })
    ).toBe(1)
  })

  it("records the unsubscribe url on a simulated send too", async () => {
    const user = await createUser("unsub-dryrun@test.local")
    await db.emailAccount.create({
      data: {
        userId: user.id,
        provider: "SMTP",
        email: "dry@freelancer.test",
        isActive: true,
        isDefault: true,
        smtpHost: "smtp.test",
        smtpPort: 465,
        smtpUser: "dry@freelancer.test",
        smtpPassEnc: "v1:dXNlcg==:dGFn:cGF5",
      },
    })
    const { outreach } = await leadFixture("dryrun@prospect.test", user.id)

    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const result = await sendEmail({
        userId: user.id,
        to: "dryrun@prospect.test",
        subject: "s",
        body: "b",
        outreachId: outreach.id,
        fromEmail: "dry@freelancer.test",
        provider: "SMTP",
      })
      expect(result.simulated).toBe(true)
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    const event = await db.outreachEvent.findFirstOrThrow({
      where: { outreachId: outreach.id, type: "SIMULATED" },
    })
    const metadata = JSON.parse(event.metadata ?? "{}")
    expect(metadata.unsubscribeUrl).toContain("/unsubscribe?token=")
  })
})
