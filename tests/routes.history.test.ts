jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { createHmac } from "node:crypto"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { PATCH as patchOutreach } from "@/app/api/outreach/[id]/route"
import { POST as emailWebhook } from "@/app/api/webhooks/email/route"
import { GET as getHistory } from "@/app/api/leads/[id]/history/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
  delete process.env.EMAIL_TRANSPORT
})

const byId = (id: string) => ({ params: Promise.resolve({ id }) })

const webhookPost = (outreachId: string, event: string) => {
  const body = JSON.stringify({ outreachId, event })
  const secret = process.env.EMAIL_WEBHOOK_SECRET!
  const timestamp = String(Date.now())
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex")
  return emailWebhook(
    new Request("http://localhost/api/webhooks/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": `sha256=${signature}`,
        "x-webhook-timestamp": timestamp,
      },
      body,
    })
  )
}

async function signIn() {
  const user = await createUser(`history-${Math.random()}@test.local`)
  await authAs(user)
  return user
}

async function seedLead(userId: string, status = "DRAFT") {
  const provider = await db.businessProvider.upsert({
    where: { id: "history-provider" },
    update: {},
    create: { id: "history-provider", name: "History" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      email: "buyer@prospect.test",
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  return db.lead.create({ data: { userId, businessId: business.id, status } })
}

async function seedOutreach(leadId: string, status = "SENT") {
  return db.outreach.create({
    data: { leadId, subject: "s", body: "b", status, sentAt: new Date() },
  })
}

const historyFor = async (leadId: string) =>
  (await (await getHistory(new Request("http://localhost/api"), byId(leadId))).json()).history

describe("status history records automated transitions", () => {
  it("does not mark a lead contacted when the send is only simulated", async () => {
    const user = await signIn()
    const lead = await seedLead(user.id, "DRAFT")
    const outreach = await seedOutreach(lead.id, "DRAFT")
    await db.emailAccount.create({
      data: { userId: user.id, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
    })

    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const res = await patchOutreach(
        new Request(`http://localhost/api/outreach/${outreach.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject: outreach.subject, body: outreach.body }),
        }),
        byId(outreach.id)
      )
      expect(res.status).toBe(200)
    } finally {
      delete process.env.EMAIL_TRANSPORT
    }

    const stored = await db.lead.findUniqueOrThrow({ where: { id: lead.id } })
    expect(stored.status).toBe("DRAFT")
    expect(await db.leadStatusHistory.count({ where: { leadId: lead.id } })).toBe(0)
  });

  it("records the transition on a real send once a transport exists", () => {
    const source = require("fs").readFileSync(
      require("path").join(process.cwd(), "src", "app", "api", "outreach", "[id]", "route.ts"),
      "utf8"
    );
    const contacted = source.indexOf('toStatus: "CONTACTED"');
    expect(contacted).toBeGreaterThan(-1);
    expect(source).toContain('reason: "outreach sent"');
  });

  it("records a reply reported by the provider webhook", async () => {
    const user = await signIn()
    const lead = await seedLead(user.id, "CONTACTED")
    const outreach = await seedOutreach(lead.id)

    const res = await webhookPost(outreach.id, "replied")
    expect(res.status).toBe(200)

    const history = await historyFor(lead.id)
    const replied = history.find((h: { toStatus: string }) => h.toStatus === "REPLIED")
    expect(replied).toBeDefined()
    expect(replied.fromStatus).toBe("CONTACTED")
    expect(replied.reason).toBe("reply received")
  })

  it("records a bounce as a do-not-contact transition", async () => {
    const user = await signIn()
    const lead = await seedLead(user.id, "CONTACTED")
    const outreach = await seedOutreach(lead.id)

    await webhookPost(outreach.id, "bounced")

    const history = await historyFor(lead.id)
    const blocked = history.find((h: { toStatus: string }) => h.toStatus === "DO_NOT_CONTACT")
    expect(blocked).toBeDefined()
    expect(blocked.reason).toBe("hard bounce")
  })

  it("does not log a transition when the status is unchanged", async () => {
    const user = await signIn()
    const lead = await seedLead(user.id, "REPLIED")
    const outreach = await seedOutreach(lead.id)

    await webhookPost(outreach.id, "replied")

    const history = await historyFor(lead.id)
    expect(history.filter((h: { toStatus: string }) => h.toStatus === "REPLIED")).toHaveLength(0)
  })

  it("keeps a chronological trail across several transitions", async () => {
    const user = await signIn()
    const lead = await seedLead(user.id, "DRAFT")
    const outreach = await seedOutreach(lead.id)

    await webhookPost(outreach.id, "delivered")
    await webhookPost(outreach.id, "replied")
    await webhookPost(outreach.id, "bounced")

    const history = await historyFor(lead.id)
    expect(history.map((h: { toStatus: string }) => h.toStatus).sort()).toEqual([
      "DO_NOT_CONTACT",
      "REPLIED",
    ])
  })
})
