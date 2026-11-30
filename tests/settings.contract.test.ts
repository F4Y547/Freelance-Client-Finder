jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import fs from "fs"
import path from "path"
import { db } from "@/lib/db"
import { authAs, createUser, resetDb } from "./helpers/db"
import { GET as getSettings, PATCH as patchSettings } from "@/app/api/settings/route"

const SETTINGS_PAGE = path.join(
  process.cwd(),
  "src",
  "app",
  "(dashboard)",
  "settings",
  "page.tsx"
)

const json = (method: string, body: unknown) =>
  new Request("http://localhost/api", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })

afterAll(async () => {
  await db.$disconnect()
})

beforeEach(async () => {
  await resetDb()
})

describe("settings API contract", () => {
  it("returns the documented field names", async () => {
    const user = await createUser("contract@test.local")
    await authAs(user)

    const { settings } = await (await getSettings()).json()
    expect(Object.keys(settings).sort()).toEqual([
      "dailySendLimit",
      "enableAutoFollowUp",
      "followUpDelays",
      "notificationPrefs",
      "sendingEndTime",
      "sendingStartTime",
      "timezone",
    ])
  })

  it("round-trips the exact payload the settings page sends", async () => {
    const user = await createUser("roundtrip@test.local")
    await authAs(user)

    const res = await patchSettings(
      json("PATCH", {
        enableAutoFollowUp: false,
        followUpDelays: [2, 6, 21],
        dailySendLimit: 25,
        sendingStartTime: "22:00",
        sendingEndTime: "06:30",
      })
    )
    expect(res.status).toBe(200)

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    const persisted = JSON.parse(stored.settings!)
    expect(persisted.enableAutoFollowUp).toBe(false)
    expect(persisted.followUpDelays).toEqual([2, 6, 21])
    expect(persisted.dailySendLimit).toBe(25)
    expect(persisted.sendingStartTime).toBe("22:00")
    expect(persisted.sendingEndTime).toBe("06:30")

    const { settings } = await (await getSettings()).json()
    expect(settings.followUpDelays).toEqual([2, 6, 21])
    expect(settings.enableAutoFollowUp).toBe(false)
  })

  it("ignores legacy field names the old page used to send", async () => {
    const user = await createUser("legacy@test.local")
    await authAs(user)
    await patchSettings(json("PATCH", { followUpDelays: [4, 9], enableAutoFollowUp: true }))

    const res = await patchSettings(
      json("PATCH", {
        autoFollowUp: false,
        followUpDelay1: 99,
        sendingWindowStart: "01:00",
      })
    )
    expect(res.status).toBe(200)

    const { settings } = await (await getSettings()).json()
    expect(settings.enableAutoFollowUp).toBe(true)
    expect(settings.followUpDelays).toEqual([4, 9])
    expect(settings.sendingStartTime).toBe("09:00")
  })
})

describe("settings page uses the API contract", () => {
  const source = () => fs.readFileSync(SETTINGS_PAGE, "utf8")

  it("reads values from the settings object, not the response root", () => {
    const text = source()
    expect(text).toContain("data.settings ?? {}")
    expect(text).toContain("settings.enableAutoFollowUp")
    expect(text).toContain("settings.followUpDelays")
    expect(text).toContain("settings.sendingStartTime")
    expect(text).toContain("settings.sendingEndTime")
  })

  it("sends the field names the API accepts", () => {
    const text = source()
    expect(text).toContain("enableAutoFollowUp: autoFollowUp")
    expect(text).toContain("followUpDelays: [followUpDelay1, followUpDelay2, followUpDelay3]")
    expect(text).toContain("sendingStartTime: sendingWindowStart")
    expect(text).toContain("sendingEndTime: sendingWindowEnd")
  })

  it("no longer sends the field names the API strips", () => {
    const text = source()
    expect(text).not.toMatch(/autoFollowUp,\s*$/)
    expect(text).not.toMatch(/followUpDelay1,\s*$/)
    expect(text).not.toMatch(/sendingWindowStart,\s*$/)
  })

  it("surfaces server validation messages instead of a generic failure", () => {
    expect(source()).toContain("data?.error || \"Failed to save settings\"")
  })
})
