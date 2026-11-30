import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { consumeCredentialLimit } from "@/lib/rate-limit"
import { captureRouteError } from "@/lib/sentry"

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
})

export async function POST(req: Request) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const { currentPassword, newPassword } = schema.parse(await req.json())
    if (!(await consumeCredentialLimit("change-password", userId, 5))) {
      return NextResponse.json({ error: "Too Many Requests" }, { status: 429 })
    }

    const user = await db.user.findUnique({ where: { id: userId } })
    if (!user?.passwordHash) {
      return NextResponse.json({ error: "This account uses external sign-in" }, { status: 400 })
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 })
    }

    const passwordHash = await bcrypt.hash(newPassword, 12)
    // Bump tokenVersion so every existing session (including the current one)
    // is revoked when the password changes.
    await db.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    })
    return NextResponse.json({ success: true, message: "Password updated. Please sign in again." })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
