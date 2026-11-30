import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { resolveUserIdFromToken } from "@/lib/auth"
import { authorizationUrl, oauthConfigured, parseProvider } from "@/lib/oauth"

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: raw } = await params
  const provider = parseProvider(raw)
  if (!provider) return NextResponse.json({ error: "Unknown provider" }, { status: 404 })
  if (!oauthConfigured(provider)) {
    return NextResponse.json(
      { error: `${provider} OAuth is not configured. Set the provider client id and secret.` },
      { status: 501 }
    )
  }

  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.redirect(new URL("/login", process.env.APP_BASE_URL || "http://localhost:3000"))

  const state = randomBytes(24).toString("base64url")
  const verifier = randomBytes(32).toString("base64url")
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 600,
    path: "/",
  }
  const response = NextResponse.redirect(authorizationUrl(provider, state, verifier))
  response.cookies.set("oauth_state", state, cookieOptions)
  response.cookies.set("oauth_verifier", verifier, cookieOptions)
  response.cookies.set("oauth_user", userId, cookieOptions)
  return response
}
