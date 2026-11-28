import type { User } from "@prisma/client"
import { SignJWT, jwtVerify } from "jose"
import { db } from "./db"
import { getJwtSecret } from "./jwt"

const JWT_SECRET = getJwtSecret()

/**
 * Verify a session cookie and resolve it to the current user id.
 *
 * A token only survives if its stored version still matches the version on the
 * user row, so logout and a password reset actually invalidate old sessions.
 * Returns null for expired, malformed, stale, or deleted users.
 */
export async function resolveUserIdFromToken(token: string | undefined): Promise<string | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET)
    const id = payload.id as string
    const user = await db.user.findUnique({ where: { id }, select: { tokenVersion: true } })
    if (!user) return null
    const ver = typeof payload.ver === "number" ? payload.ver : null
    if (ver === null || ver !== user.tokenVersion) return null
    return id
  } catch {
    return null
  }
}

export async function issuePasswordResetToken(
  email: string
): Promise<{ user: User; token: string } | null> {
  const user = await findUserByEmail(email)
  if (!user) return null

  const token = await new SignJWT({
    id: user.id,
    email: user.email,
    purpose: "password-reset",
    pw: user.updatedAt.getTime(),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("30m")
    .sign(JWT_SECRET)

  return { user, token }
}

export const RESET_REQUEST_MESSAGE =
  "If an account exists, a reset link has been sent"

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function findUserByEmail(email: string): Promise<User | null> {
  const normalized = normalizeEmail(email)

  const direct = await db.user.findUnique({ where: { email: normalized } })
  if (direct) return direct

  // `contains` cannot use the email index, so bound the scan. This path runs
  // on every failed login attempt.
  const candidates = await db.user.findMany({
    where: { email: { contains: email.trim(), mode: "insensitive" } },
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
    take: 25,
  })
  const match = candidates.find((candidate) => candidate.email.toLowerCase() === normalized)
  if (!match) return null

  try {
    return await db.user.update({ where: { id: match.id }, data: { email: normalized } })
  } catch {
    return db.user.findUnique({ where: { email: normalized } })
  }
}
