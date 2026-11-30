import { NextResponse } from "next/server"
import { z } from "zod"
import { issuePasswordResetToken, RESET_REQUEST_MESSAGE } from "@/lib/auth"
import { sendPasswordResetEmail } from "@/lib/email"
import { captureRouteError } from "@/lib/sentry"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { normalizeEmail } from "@/lib/auth"

const requestSchema = z.object({
  email: z.string().trim().email(),
})

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email } = requestSchema.parse(body)

    if (!(await consumeCredentialLimit("password-reset-request", normalizeEmail(email), 5))) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }

    const issued = await issuePasswordResetToken(email)

    if (issued) {
      // A failure here must never change the response: telling the caller
      // whether the account exists would allow email enumeration.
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
