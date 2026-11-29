jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getSettings, PATCH as patchSettings } from "@/app/api/settings/route"
import { PATCH as patchOutreach } from "@/app/api/outreach/[id]/route"

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

const json = (method: string, body: unknown) =>
  new Request("http://localhost/api", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

async function makeOutreach(userId: string) {
  const provider = await db.businessProvider.upsert({
    where: { id: "settings-provider" },
    update: {},
    create: { id: "settings-provider", name: "Settings" },
  })
  const business = await db.business.create({
    data: {
      name: `Biz ${Math.random()}`,
      email: `target${Math.random()}@test.local`,
      providerId: provider.id,
      providerBusinessId: `p-${Math.random()}`,
    },
  })
  const lead = await db.lead.create({
    data: { userId, businessId: business.id, consentStatus: "OPTED_IN" },
  })
  const outreach = await db.outreach.create({
    data: { leadId: lead.id, subject: "s", body: "b", status: "DRAFT" },
  })
  await db.emailAccount.create({
    data: { userId, provider: "GMAIL", email: "me@test.local", isActive: true, isDefault: true },
  })
  return { lead, outreach }
}

const send = (id: string) =>
  patchOutreach(json("PATCH", { status: "SENT" }), { params: Promise.resolve({ id }) })

describe("user settings", () => {
  it("returns defaults and persists updates", async () => {
    const user = await createUser("settings@test.local")
    await authAs(user)

    const defaults = await (await getSettings()).json()
    expect(defaults.settings).toMatchObject({ dailySendLimit: 50, followUpDelays: [3, 7, 14] })

    const saved = await patchSettings(
      json("PATCH", { dailySendLimit: 10, followUpDelays: [2, 5], enableAutoFollowUp: false })
    )
    expect(saved.status).toBe(200)

    const reread = await (await getSettings()).json()
    expect(reread.settings.dailySendLimit).toBe(10)
    expect(reread.settings.followUpDelays).toEqual([2, 5])
    expect(reread.settings.enableAutoFollowUp).toBe(false)
    expect(reread.settings.sendingStartTime).toBe("09:00")
  })

  it("rejects out-of-range limits", async () => {
    const user = await createUser("settings-invalid@test.local")
    await authAs(user)

    expect((await patchSettings(json("PATCH", { dailySendLimit: 0 }))).status).toBe(400)
    expect((await patchSettings(json("PATCH", { dailySendLimit: 5000 }))).status).toBe(400)
  })

  it("survives a corrupt settings column", async () => {
    const user = await createUser("settings-corrupt@test.local")
    await authAs(user)
    await db.user.update({ where: { id: user.id }, data: { settings: "{not json" } })

    const res = await (await getSettings()).json()
    expect(res.settings.dailySendLimit).toBe(50)
  })

  it("rejects malformed sending-window times", async () => {
    const user = await createUser("settings-times@test.local")
    await authAs(user)

    for (const bad of ["banana", "25:00", "09:60", "9am", ""]) {
      const res = await patchSettings(json("PATCH", { sendingStartTime: bad }))
      expect(res.status).toBe(400)
    }

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(stored.settings ?? "").not.toContain("banana")
  })

  it("accepts valid sending-window times, including overnight windows", async () => {
    const user = await createUser("settings-times-ok@test.local")
    await authAs(user)

    const res = await patchSettings(
      json("PATCH", { sendingStartTime: "22:00", sendingEndTime: "06:30", timezone: "Asia/Dhaka" })
    )
    expect(res.status).toBe(200)

    const body = await (await getSettings()).json()
    expect(body.settings.sendingStartTime).toBe("22:00")
    expect(body.settings.sendingEndTime).toBe("06:30")
  })

  it("rejects an unknown timezone", async () => {
    const user = await createUser("settings-tz@test.local")
    await authAs(user)

    const res = await patchSettings(json("PATCH", { timezone: "Mars/Olympus_Mons" }))
    expect(res.status).toBe(400)
  })

  it("rejects follow-up delays that would break scheduling", async () => {
    const user = await createUser("settings-delays@test.local")
    await authAs(user)

    expect((await patchSettings(json("PATCH", { followUpDelays: [0] }))).status).toBe(400)
    expect((await patchSettings(json("PATCH", { followUpDelays: [-3] }))).status).toBe(400)
    expect((await patchSettings(json("PATCH", { followUpDelays: [1.5] }))).status).toBe(400)
    expect((await patchSettings(json("PATCH", { followUpDelays: [1e9] }))).status).toBe(400)
    expect((await patchSettings(json("PATCH", { followUpDelays: Array(31).fill(1) }))).status).toBe(400)
  })
})

describe("outreach follow-up scheduling honours settings", () => {
  it("schedules the configured delays", async () => {
    const user = await createUser("fu-config@test.local")
    await authAs(user)
    await patchSettings(json("PATCH", { followUpDelays: [1, 4], sendingStartTime: "00:00", sendingEndTime: "23:59" }))
    const { outreach } = await makeOutreach(user.id)

    const res = await send(outreach.id)
    expect(res.status).toBe(502)

    const stored = await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })
    expect(stored.status).toBe("DRAFT")
  })

  it("creates follow-ups at the configured delays once sending is possible", async () => {
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const user = await createUser("fu-schedule@test.local")
      await authAs(user)
      await patchSettings(
        json("PATCH", {
          followUpDelays: [2, 6],
          enableAutoFollowUp: true,
          sendingStartTime: "00:00",
          sendingEndTime: "23:59",
        })
      )
      const { outreach } = await makeOutreach(user.id)

      const res = await send(outreach.id)
      expect(res.status).toBe(200)

      const followUps = await db.followUp.findMany({
        where: { outreachId: outreach.id },
        orderBy: { scheduledAt: "asc" },
      })
      expect(followUps).toHaveLength(2)

      const delays = followUps.map((f) =>
        Math.round((new Date(f.scheduledAt).getTime() - Date.now()) / 86400000)
      )
      expect(delays[0]).toBe(2)
      expect(delays[1]).toBe(6)
    } finally {
      if (previousTransport === undefined) delete process.env.EMAIL_TRANSPORT
      else process.env.EMAIL_TRANSPORT = previousTransport
    }
  })

  it("schedules nothing when auto follow-up is disabled", async () => {
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const user = await createUser("fu-disabled@test.local")
      await authAs(user)
      await patchSettings(
        json("PATCH", {
          enableAutoFollowUp: false,
          followUpDelays: [1, 2],
          sendingStartTime: "00:00",
          sendingEndTime: "23:59",
        })
      )
      const { outreach } = await makeOutreach(user.id)

      const res = await send(outreach.id)
      expect(res.status).toBe(200)
      expect(await db.followUp.count({ where: { outreachId: outreach.id } })).toBe(0)
    } finally {
      if (previousTransport === undefined) delete process.env.EMAIL_TRANSPORT
      else process.env.EMAIL_TRANSPORT = previousTransport
    }
  })

  it("refuses to send outside the configured sending window", async () => {
    const previousTransport = process.env.EMAIL_TRANSPORT
    process.env.EMAIL_TRANSPORT = "dry-run"
    try {
      const user = await createUser("window@test.local")
      await authAs(user)
      // A one-minute window that is guaranteed not to contain "now"
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date())
      const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "00")
      const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "00")
      const closed = `${String((hour + 2) % 24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`

      await patchSettings(
        json("PATCH", {
          sendingStartTime: closed,
          sendingEndTime: closed,
          timezone: "UTC",
        })
      )
      const { lead, outreach } = await makeOutreach(user.id)

      const res = await send(outreach.id)
      expect(res.status).toBe(429)

      expect((await db.outreach.findUniqueOrThrow({ where: { id: outreach.id } })).status).toBe("DRAFT")
      expect((await db.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe("DRAFT")
      expect(await db.outreachEvent.count({ where: { outreachId: outreach.id } })).toBe(0)
    } finally {
      if (previousTransport === undefined) delete process.env.EMAIL_TRANSPORT
      else process.env.EMAIL_TRANSPORT = previousTransport
    }
  })
})
