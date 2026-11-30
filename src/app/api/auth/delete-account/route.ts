import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"
import { captureRouteError } from "@/lib/sentry"

const schema = z.object({ password: z.string().min(1), confirmation: z.literal("DELETE") })

export async function POST(req: Request) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const { password, confirmation } = schema.parse(await req.json())
    const user = await db.user.findUnique({ where: { id: userId } })
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: "Password is incorrect" }, { status: 400 })
    }
    // `confirmation` is validated by the schema; deferred until after the
    // password check so a wrong password never confirms anything.
    void confirmation

    // Relations cascade at the database level. Imported Business rows carry
    // ownerId with ON DELETE CASCADE, so they are removed with the account.
    await db.user.delete({ where: { id: userId } })
    const response = NextResponse.json({ success: true })
    response.cookies.delete("token")
    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
