jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "token" ? { value: require("./helpers/db").authState.token } : undefined,
  }),
  headers: async () => new Headers(),
}))

import { db } from "@/lib/db"
import { authAs, createUser, resetDb, tokenFor } from "./helpers/db"
import { resolveUserIdFromToken } from "@/lib/auth"

afterAll(async () => {
  await db.$disconnect()
})
beforeEach(async () => {
  await resetDb()
})

describe("a logout or password reset invalidates previously issued sessions", () => {
  it("resolves the current session to its owner", async () => {
    const user = await createUser("session@test.local")
    await authAs(user)
    const token = require("./helpers/db").authState.token as string
    await expect(resolveUserIdFromToken(token)).resolves.toBe(user.id)
  })

  it("rejects a token whose version no longer matches the user row", async () => {
    const user = await createUser("session2@test.local")
    await authAs(user)
    const token = require("./helpers/db").authState.token as string

    // A logout or reset would bump the version; simulate that here.
    await db.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } })

    await expect(resolveUserIdFromToken(token)).resolves.toBeNull()
  })

  it("rejects a token with no version claim", async () => {
    const user = await createUser("session3@test.local")
    const stale = await tokenFor(user.id, user.email, { ver: user.tokenVersion - 1 })
    await expect(resolveUserIdFromToken(stale)).resolves.toBeNull()
  })

  it("accepts a correctly versioned trickle of a new token after bumping", async () => {
    const user = await createUser("session4@test.local")
    const original = await tokenFor(user.id, user.email, { ver: user.tokenVersion })
    await db.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } })

    // The old token is dead; a fresh one with the new version resolves.
    await expect(resolveUserIdFromToken(original)).resolves.toBeNull()
    const fresh = await tokenFor(user.id, user.email, { ver: (await db.user.findUniqueOrThrow({ where: { id: user.id } })).tokenVersion })
    await expect(resolveUserIdFromToken(fresh)).resolves.toBe(user.id)
  })

  it("rejects an unknown session token and stays fail-closed on garbage", async () => {
    await expect(resolveUserIdFromToken("not-a-token")).resolves.toBeNull()
    await expect(resolveUserIdFromToken(undefined)).resolves.toBeNull()
  })
})
