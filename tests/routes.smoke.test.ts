jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb, setToken, tokenFor } from "./helpers/db"
import { GET as authMe } from "@/app/api/auth/me/route"
import { SignJWT } from "jose"

describe("route test harness", () => {
  beforeEach(async () => {
    await resetDb()
  })

  afterAll(async () => {
    await db.$disconnect()
  })

  it("resolves the caller from the mocked token cookie", async () => {
    const user = await createUser("harness@test.local", "Harness User")
    await authAs(user)

    const res = await authMe()
    expect(res.status).toBe(200)

    const body = await res.json()
    expect(body.user.email).toBe("harness@test.local")
  })

  it("returns 401 without a token", async () => {
    setToken("")
    const res = await authMe()
    expect(res.status).toBe(401)
  })

  it("rejects a token minted without a session version claim", async () => {
    const user = await createUser("legacy@test.local", "Legacy Session")
    const legacy = await new SignJWT({ id: user.id, email: user.email })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!))
    setToken(legacy)
    const res = await authMe()
    expect(res.status).toBe(401)
  })

  it("rejects a stale session version (revoked in another tab)", async () => {
    const user = await createUser("stale@test.local", "Stale Session")
    setToken(await tokenFor(user.id, user.email, { ver: 999 }))
    const res = await authMe()
    expect(res.status).toBe(401)
  })

  it("reports a database failure as 500, not as an expired session", async () => {
    const user = await createUser("outage@test.local", "Outage User")
    await authAs(user)
    const spy = jest.spyOn(db.user, "findUnique").mockRejectedValueOnce(new Error("db down"))
    const res = await authMe()
    spy.mockRestore()
    expect(res.status).toBe(500)
  })
})
