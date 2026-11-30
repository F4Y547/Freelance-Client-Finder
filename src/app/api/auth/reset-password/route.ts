import { NextResponse } from "next/server"
import { z } from "zod"
import { db } from "@/lib/db"
import { issuePasswordResetToken, normalizeEmail, RESET_REQUEST_MESSAGE } from "@/lib/auth"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { sendPasswordResetEmail } from "@/lib/email"
import { getJwtSecret } from "@/lib/jwt"
import { captureRouteError } from "@/lib/sentry"

const JWT_SECRET = getJwtSecret()

const requestResetSchema = z.object({
  email: z.string().trim().email(),
})

const resetSchema = z.object({
  token: z.string(),
  password: z.string().min(8),
})

export async function POST(req: Request) {
  try {
    const body = await req.json()

    if (body.token) {
      const data = resetSchema.parse(body)

      if (!(await consumeCredentialLimit("password-reset-token", data.token, 5))) {
        return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
      }

      let payload
      try {
        const { payload: verified } = await import("jose").then((j) =>
          j.jwtVerify(data.token, JWT_SECRET)
        )
        payload = verified
      } catch {
        return NextResponse.json({ error: "Invalid or expired reset token" }, { status: 400 })
      }

      if (payload.purpose !== "password-reset") {
        return NextResponse.json({ error: "Invalid or expired reset token" }, { status: 400 })
      }

      const userId = payload.id as string
      const user = await db.user.findUnique({ where: { id: userId } })
      if (!user || user.email !== payload.email) {
        return NextResponse.json({ error: "Invalid or expired reset token" }, { status: 400 })
      }

      if (payload.pw !== user.updatedAt.getTime()) {
        return NextResponse.json(
          { error: "This reset link has already been used or is no longer valid" },
          { status: 400 }
        )
      }

      const bcrypt = await import("bcryptjs")
      const passwordHash = await bcrypt.hash(data.password, 12)

      // Bumping tokenVersion invalidates any session issued before this
      // reset, so a stolen cookie dies the moment the password changes.
      await db.user.update({
        where: { id: userId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      })

      return NextResponse.json({ success: true, message: "Password reset successful" })
    }

    const data = requestResetSchema.parse(body)

    if (!(await consumeCredentialLimit("password-reset-request", normalizeEmail(data.email), 5))) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }

    const issued = await issuePasswordResetToken(data.email)

    if (issued) {
      // Same contract as /api/auth/forgot-password: a send failure never
      // changes the response, so the endpoint cannot be used to probe accounts.
      const sent = await sendPasswordResetEmail({
        to: issued.user.email,
        name: issued.user.name,
        token: issued.token,
      }).catch(() => ({ success: false, error: "send threw" }))
      if (!sent.success) {
        console.warn(`password reset email failed for ${issued.user.email}: ${sent.error}`)
      }
    }

    const response: Record<string, unknown> = {
      success: true,
      message: RESET_REQUEST_MESSAGE,
    }

    if (issued && process.env.NODE_ENV !== "production" && process.env.EXPOSE_RESET_TOKEN === "true") {
      response.resetToken = issued.token
    }

    return NextResponse.json(response)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
