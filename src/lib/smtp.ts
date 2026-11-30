import crypto from "node:crypto"
import { getJwtSecret } from "./jwt"
import { assertPublicHost } from "./net"

/**
 * Per-mailbox SMTP settings with the password sealed at rest.
 *
 * The password is encrypted with AES-256-GCM under a key derived from
 * APP_SECRET (JWT_SECRET through the shared helper as the fallback for
 * existing deployments), so the database never holds a plaintext credential
 * and a leaked file alone is not enough to send as the user.
 */

const FORMAT = "v1"

function encryptionKey(): Buffer {
  const secret = process.env.APP_SECRET
    ? Buffer.from(process.env.APP_SECRET, "utf8")
    : getJwtSecret()
  return crypto.createHash("sha256").update(secret).digest()
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return [FORMAT, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(":")
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(":")
  if (version !== FORMAT || !iv || !tag || !data) {
    throw new Error("Stored SMTP password is not in the expected format")
  }
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"))
  decipher.setAuthTag(Buffer.from(tag, "base64"))
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8")
}

export interface SmtpSettings {
  host: string
  port: number
  secure: boolean
  user?: string
  pass?: string
  oauth?: {
    clientId: string
    clientSecret: string
    accessToken: string
    refreshToken: string
  }
}

type StoredSmtpAccount = {
  smtpHost: string | null
  smtpPort: number | null
  smtpSecure: boolean
  smtpUser: string | null
  smtpPassEnc: string | null
}

/**
 * Settings for a connected SMTP mailbox, or null when the mailbox has none
 * (OAuth-era rows) or the stored password cannot be opened — callers then fall
 * back to the global relay instead of failing the send outright.
 */
export function accountSmtpSettings(account: StoredSmtpAccount): SmtpSettings | null {
  if (!account.smtpHost || !account.smtpPassEnc) return null
  try {
    return {
      host: account.smtpHost,
      port: account.smtpPort || 587,
      secure: account.smtpSecure,
      user: account.smtpUser || undefined,
      pass: decryptSecret(account.smtpPassEnc),
    }
  } catch {
    return null
  }
}

/** Shared relay configured through SMTP_* environment variables, if any. */
export function globalSmtpSettings(): SmtpSettings | null {
  const host = process.env.SMTP_HOST
  if (!host) return null
  const port = parseInt(process.env.SMTP_PORT || "587", 10)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  return { host, port, secure: port === 465, user: user || undefined, pass: pass || undefined }
}

export async function createSmtpTransport(settings: SmtpSettings) {
  const nodemailer = (await import("nodemailer")).default
  const auth = settings.oauth
    ? {
        type: "OAuth2",
        user: settings.user,
        clientId: settings.oauth.clientId,
        clientSecret: settings.oauth.clientSecret,
        refreshToken: settings.oauth.refreshToken,
        accessToken: settings.oauth.accessToken,
      }
    : settings.user && settings.pass
      ? { user: settings.user, pass: settings.pass }
      : undefined

  return nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    auth,
  })
}

/**
 * Round-trips a connection (and login) against the provider. Used before a
 * mailbox is saved so a typo never becomes a "connected" account that fails
 * on the first real send.
 */
export async function verifySmtp(settings: SmtpSettings): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    // Never open a socket to an internal host on a user's instruction.
    await assertPublicHost(settings.host)
    const transport = await createSmtpTransport(settings)
    await transport.verify()
    return { ok: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: message }
  }
}
