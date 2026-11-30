import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { resolveUserIdFromToken } from "@/lib/auth"
import { exchangeCode, parseProvider, saveOAuthAccount } from "@/lib/oauth"
import { captureRouteError } from "@/lib/sentry"

export async function GET(
  req: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: raw } = await params
  const provider = parseProvider(raw)
  const appUrl = process.env.APP_BASE_URL || "http://localhost:3000"
  if (!provider) return NextResponse.redirect(new URL("/email-accounts?error=provider", appUrl))

  const cookieStore = await cookies()
  const state = cookieStore.get("oauth_state")?.value
  const verifier = cookieStore.get("oauth_verifier")?.value
  const url = new URL(req.url)
  const returnedState = url.searchParams.get("state")
  const code = url.searchParams.get("code")
  const error = url.searchParams.get("error")

  if (error || !state || !verifier || !returnedState || returnedState !== state || !code) {
    return NextResponse.redirect(new URL("/email-accounts?error=invalid-callback", appUrl))
  }

  // The user must still hold a valid session; the short-lived oauth_user cookie
  // is only a convenience, never an authentication credential by itself.
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId || userId !== cookieStore.get("oauth_user")?.value) {
    return NextResponse.redirect(new URL("/login", appUrl))
  }

  try {
    const result = await exchangeCode(provider, code, verifier)
    if (!result) {
      return NextResponse.redirect(new URL("/email-accounts?error=token-exchange", appUrl))
    }
    await saveOAuthAccount(userId, provider, result)
    const response = NextResponse.redirect(new URL("/email-accounts?connected=1", appUrl))
    response.cookies.delete("oauth_state")
    response.cookies.delete("oauth_verifier")
    response.cookies.delete("oauth_user")
    return response
  } catch (error) {
    captureRouteError(error)
    return NextResponse.redirect(new URL("/email-accounts?error=exchange-failed", appUrl))
  }
}
