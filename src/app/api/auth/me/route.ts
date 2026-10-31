import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { jwtVerify } from "jose"
import { db } from "@/lib/db"
import { getJwtSecret } from "@/lib/jwt"

export async function GET() {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get("token")?.value

    if (!token) {
      return NextResponse.json({ user: null }, { status: 401 })
    }

    // Secret misconfiguration is a server fault, not an auth failure — let it
    // fall through to the outer catch so it surfaces as a 500 instead of
    // quietly logging everyone out.
    const secret = getJwtSecret()

    let payload
    try {
      ;({ payload } = await jwtVerify(token, secret))
    } catch {
      // Expired, tampered, or signed with a rotated secret: genuinely not
      // authenticated.
      return NextResponse.json({ user: null }, { status: 401 })
    }

    const user = await db.user.findUnique({
      where: { id: payload.id as string },
      select: { id: true, email: true, name: true, image: true, role: true, tokenVersion: true },
    })

    if (!user || typeof payload.ver !== "number" || payload.ver !== user.tokenVersion) {
      return NextResponse.json({ user: null }, { status: 401 })
    }

    return NextResponse.json({ user })
  } catch (error) {
    // Database or other infrastructure failure. Reporting this as 401 would
    // masquerade as "session expired" and bounce a valid user to the login
    // page — surface it as a server error instead.
    console.error("[api/auth/me] unexpected error:", error)
    return NextResponse.json({ user: null }, { status: 500 })
  }
}
