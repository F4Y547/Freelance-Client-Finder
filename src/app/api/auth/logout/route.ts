import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"
import { resolveUserIdFromToken } from "@/lib/auth"

export async function POST() {
  // Clear the cookie, and bump the user's session version so the old token
  // cannot be replayed server-side later.
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get("token")?.value
    const userId = await resolveUserIdFromToken(token)
    if (userId) {
      await db.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } })
    }
  } catch {
    // Logout must succeed even if the session is already invalid.
  }

  const response = NextResponse.json({ success: true })
  response.cookies.set("token", "", { maxAge: 0, path: "/" })
  return response
}
