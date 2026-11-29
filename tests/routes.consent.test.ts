jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

jest.mock("@/lib/email", () => {
  const actual = jest.requireActual("@/lib/email")
  return {
    ...actual,
    sendEmail: jest.fn(async () => ({ success: true, messageId: "test-message" })),
  }
})

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { PATCH as patchLead } from "@/app/api/leads/[id]/route"
import { PATCH as patchOutreach } from "@/app/api/outreach/[id]/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  delete process.env.EMAIL_TRANSPORT
})

async function seed() {
  const user = await createUser(`consent-${Math.random()}@test.local`)
  await authAs(user)
  const provider = await db.businessProvider.create({
    data: { id: `consent-provider-${Math.random()}`, name: "Consent" },
  })
  const business = await db.business.create({
    data: {
      name: "Consent Business",
      providerId: provider.id,
      providerBusinessId: `consent-${Math.random()}`,
      email: `lead-${Math.random()}@example.com`,
    },
  })
  const lead = await db.lead.create({
    data: { userId: user.id, businessId: business.id },
  })
  await db.emailAccount.create({
    data: { userId: user.id, provider: "SMTP", email: "me@example.com", isDefault: true },
  })
  const outreach = await db.outreach.create({
    data: { leadId: lead.id, subject: "Hello", body: "Hi there" },
  })
  return { user, business, lead, outreach }
}

const patch = (url: string, body: unknown) =>
  new Request(`http://localhost${url}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

describe("recipient consent gate", () => {
  it("blocks outreach until the recipient is opted in", async () => {
    const { lead, outreach } = await seed()

    const blocked = await patchOutreach(
      patch(`/api/outreach/${outreach.id}`, { status: "SENT" }),
      { params: Promise.resolve({ id: outreach.id }) }
    )
    expect(blocked.status).toBe(400)
    expect((await blocked.json()).error).toMatch(/consent/i)
    expect(await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).toMatchObject({
      status: "DRAFT",
    })

    const consent = await patchLead(patch(`/api/leads/${lead.id}`, {
      consentStatus: "OPTED_IN",
      consentSource: "confirmed-in-clientfinder",
    }), { params: Promise.resolve({ id: lead.id }) })
    expect(consent.status).toBe(200)
    expect((await consent.json()).lead.consentStatus).toBe("OPTED_IN")

    const sent = await patchOutreach(
      patch(`/api/outreach/${outreach.id}`, { status: "SENT" }),
      { params: Promise.resolve({ id: outreach.id }) }
    )
    expect(sent.status).toBe(200)
    expect(await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).toMatchObject({
      status: "SENT",
    })
  })

  it("adds an opted-out address to the suppression list", async () => {
    const { lead, business } = await seed()

    const res = await patchLead(
      patch(`/api/leads/${lead.id}`, { consentStatus: "OPTED_OUT" }),
      { params: Promise.resolve({ id: lead.id }) }
    )
    expect(res.status).toBe(200)
    expect(
      await db.suppressionList.findFirst({
        where: { userId: lead.userId, email: business.email!.toLowerCase() },
      })
    ).not.toBeNull()
  })
})
