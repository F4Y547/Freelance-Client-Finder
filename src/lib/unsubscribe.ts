import { createHmac, timingSafeEqual } from "crypto"
import { getJwtSecret } from "./jwt"

// Domain-separated key: an unsubscribe token never shares key material with
// session JWTs, so a leak in one subsystem cannot forge the other.
function unsubscribeKey(): Buffer {
  return createHmac("sha256", getJwtSecret()).update("unsubscribe-v1").digest()
}

function appBaseUrl(): string {
  return (
    process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ).replace(/\/+$/, "")
}

function sign(payload: string): string {
  return createHmac("sha256", unsubscribeKey()).update(payload).digest("base64url")
}

/**
 * A self-contained, non-expiring unsubscribe token. Unsubscribe links must
 * keep working months after the send, so the token carries its own claims
 * (recipient + sender) instead of referencing a row that may be deleted.
 * HMAC'd with the session secret so nobody can mint one for an arbitrary
 * address.
 */
export function unsubscribeToken(userId: string, email: string): string {
  const payload = Buffer.from(`${userId}\n${email.trim().toLowerCase()}`, "utf8").toString(
    "base64url"
  )
  return `${payload}.${sign(payload)}`
}

export function verifyUnsubscribeToken(
  token: string | null | undefined
): { userId: string; email: string } | null {
  if (!token) return null
  const dot = token.lastIndexOf(".")
  if (dot <= 0 || dot === token.length - 1) return null

  const payload = token.slice(0, dot)
  const provided = Buffer.from(token.slice(dot + 1), "utf8")
  const expected = Buffer.from(sign(payload), "utf8")
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null

  try {
    const raw = Buffer.from(payload, "base64url").toString("utf8")
    const newline = raw.indexOf("\n")
    if (newline <= 0) return null
    const userId = raw.slice(0, newline)
    const email = raw.slice(newline + 1).trim().toLowerCase()
    if (!userId || !email || !email.includes("@")) return null
    return { userId, email }
  } catch {
    return null
  }
}

export function unsubscribeUrl(userId: string, email: string): string {
  return `${appBaseUrl()}/unsubscribe?token=${encodeURIComponent(unsubscribeToken(userId, email))}`
}
