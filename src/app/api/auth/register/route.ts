import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { db } from "@/lib/db"
import { findUserByEmail, normalizeEmail } from "@/lib/auth"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { captureRouteError } from "@/lib/sentry"

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().trim().email(),
  password: z.string().min(8),
})

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, email, password } = registerSchema.parse(body)
    const normalizedEmail = normalizeEmail(email)

    if (!(await consumeCredentialLimit("register", normalizedEmail, 5))) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }

    const existingUser = await findUserByEmail(normalizedEmail)
    if (existingUser) {
      // Do not confirm which addresses are registered: the same response is
      // returned for a new account and an existing one. A real signup email
      // would go here in a deployment with transactional mail configured.
      return NextResponse.json({ success: true }, { status: 201 })
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const user = await db.user.create({
      data: { name, email: normalizedEmail, passwordHash },
    })

    await db.freelancerProfile.create({
      data: { userId: user.id, displayName: name },
    })

    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
