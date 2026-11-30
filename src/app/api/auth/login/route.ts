import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { findUserByEmail, normalizeEmail } from "@/lib/auth"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { SignJWT } from "jose"
import { getJwtSecret } from "@/lib/jwt"
import { captureRouteError } from "@/lib/sentry"

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
})

// A real hash, computed at cost 12. The previous literal was 66 characters and
// bcrypt short-circuits on a wrong-length hash, so the "dummy" compare did no
// KDF work and left a ~240ms gap that made accounts enumerable.
const DUMMY_HASH = bcrypt.hashSync("timing-equalizer-never-matches", 12)

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email, password } = loginSchema.parse(body)

    // Shared, account-keyed limiter: safe even without a trusted proxy and
    // impossible to evade by rotating headers or using many source IPs.
    if (!(await consumeCredentialLimit("login", normalizeEmail(email), 10))) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }

    const user = await findUserByEmail(email)
    if (!user?.passwordHash) {
      // Burn the same work a real verification would, so an unknown email is
      // not distinguishable by response time.
      await bcrypt.compare(password, DUMMY_HASH)
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 })
    }

    const isValid = await bcrypt.compare(password, user.passwordHash)
    if (!isValid) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 })
    }

    const token = await new SignJWT({ id: user.id, email: user.email, ver: user.tokenVersion })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("7d")
      .sign(getJwtSecret())

    const response = NextResponse.json({ success: true })
    response.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    })

    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
