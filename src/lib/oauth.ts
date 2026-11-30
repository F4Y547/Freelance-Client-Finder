import { createHash } from "node:crypto"
import { db } from "./db"
import { decryptSecret, encryptSecret, type SmtpSettings } from "./smtp"

export type OAuthProvider = "GMAIL" | "OUTLOOK"

const PROVIDERS: Record<OAuthProvider, {
  clientId?: string
  clientSecret?: string
  authorize: string
  token: string
  userinfo: string
  scopes: string[]
  smtpHost: string
  smtpPort: number
}> = {
  GMAIL: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    userinfo: "https://openidconnect.googleapis.com/v1/userinfo",
    scopes: ["openid", "email", "https://www.googleapis.com/auth/gmail.send"],
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
  },
  OUTLOOK: {
    clientId: process.env.MICROSOFT_CLIENT_ID,
    clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    userinfo: "https://graph.microsoft.com/oidc/userinfo",
    scopes: ["openid", "email", "https://graph.microsoft.com/SMTP.Send"],
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
  },
}

export function oauthConfigured(provider: OAuthProvider): boolean {
  const config = PROVIDERS[provider]
  return Boolean(config.clientId && config.clientSecret)
}

export function redirectUri(provider: OAuthProvider): string {
  const base = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "")
  return `${base}/api/auth/oauth/${provider.toLowerCase()}/callback`
}

function providerFromString(value: string): OAuthProvider | null {
  if (value.toLowerCase() === "gmail" || value.toLowerCase() === "google") return "GMAIL"
  if (value.toLowerCase() === "outlook" || value.toLowerCase() === "microsoft") return "OUTLOOK"
  return null
}

export function parseProvider(value: string): OAuthProvider | null {
  return providerFromString(value)
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url")
}

export function authorizationUrl(provider: OAuthProvider, state: string, verifier: string): string {
  const config = PROVIDERS[provider]
  const url = new URL(config.authorize)
  url.searchParams.set("client_id", config.clientId!)
  url.searchParams.set("redirect_uri", redirectUri(provider))
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", config.scopes.join(" "))
  url.searchParams.set("state", state)
  url.searchParams.set("code_challenge", pkceChallenge(verifier))
  url.searchParams.set("code_challenge_method", "S256")
  if (provider === "GMAIL") {
    url.searchParams.set("access_type", "offline")
    url.searchParams.set("prompt", "consent")
  }
  return url.toString()
}

export async function exchangeCode(
  provider: OAuthProvider,
  code: string,
  verifier: string
): Promise<{ email: string; accessToken: string; refreshToken: string | null; expiresAt: Date | null } | null> {
  const config = PROVIDERS[provider]
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(provider),
    client_id: config.clientId!,
    client_secret: config.clientSecret!,
    code_verifier: verifier,
  })
  const response = await fetch(config.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) return null
  const token = await response.json() as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
  }
  if (!token.access_token) return null

  const profile = await fetch(config.userinfo, {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  })
  if (!profile.ok) return null
  const user = await profile.json() as { email?: string }
  if (!user.email) return null

  return {
    email: user.email.toLowerCase(),
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: typeof token.expires_in === "number"
      ? new Date(Date.now() + token.expires_in * 1000)
      : null,
  }
}

export async function saveOAuthAccount(
  userId: string,
  provider: OAuthProvider,
  result: NonNullable<Awaited<ReturnType<typeof exchangeCode>>>
) {
  const existing = await db.emailAccount.findFirst({ where: { userId, email: result.email } })
  const data = {
    provider,
    email: result.email,
    accessToken: encryptSecret(result.accessToken),
    refreshToken: result.refreshToken ? encryptSecret(result.refreshToken) : null,
    expiresAt: result.expiresAt,
    isActive: true,
  }
  if (existing) return db.emailAccount.update({ where: { id: existing.id }, data })
  return db.emailAccount.create({
    data: {
      userId,
      ...data,
      isDefault: (await db.emailAccount.count({ where: { userId } })) === 0,
    },
  })
}

async function refreshAccessToken(account: {
  id: string
  provider: string
  refreshToken: string | null
}): Promise<string | null> {
  if (!account.refreshToken) return null
  const provider = account.provider as OAuthProvider
  const config = PROVIDERS[provider]
  if (!config?.clientId || !config.clientSecret) return null
  try {
    const response = await fetch(config.token, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: decryptSecret(account.refreshToken),
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) return null
    const data = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number }
    if (!data.access_token) return null
    await db.emailAccount.update({
      where: { id: account.id },
      data: {
        accessToken: encryptSecret(data.access_token),
        ...(data.refresh_token ? { refreshToken: encryptSecret(data.refresh_token) } : {}),
        expiresAt: typeof data.expires_in === "number" ? new Date(Date.now() + data.expires_in * 1000) : null,
      },
    })
    return data.access_token
  } catch {
    return null
  }
}

/** Real SMTP-over-OAuth2 settings; returns null when tokens are missing/unusable. */
export async function oauthSmtpSettings(account: {
  id: string
  provider: string
  email: string
  accessToken: string | null
  refreshToken: string | null
  expiresAt: Date | null
}): Promise<SmtpSettings | null> {
  if (account.provider !== "GMAIL" && account.provider !== "OUTLOOK") return null
  if (!account.accessToken) return null
  const config = PROVIDERS[account.provider as OAuthProvider]
  if (!config.clientId || !config.clientSecret) return null
  let accessToken: string
  try {
    accessToken = decryptSecret(account.accessToken)
    if (!accessToken) return null
    if (account.expiresAt && account.expiresAt.getTime() < Date.now() + 60_000) {
      accessToken = (await refreshAccessToken(account)) ?? accessToken
    }
  } catch {
    return null
  }
  return {
    host: config.smtpHost,
    port: config.smtpPort,
    secure: account.provider === "GMAIL",
    user: account.email,
    oauth: {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      accessToken,
      refreshToken: account.refreshToken ? decryptSecret(account.refreshToken) : "",
    },
  }
}
