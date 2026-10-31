import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { db } from "@/lib/db"

export async function GET() {
  // Services are shared reference data, but the route still requires a live
  // session: middleware only checks the JWT signature/expiry, not tokenVersion,
  // so a revoked cookie would otherwise keep reading this endpoint.
  const cookieStore = await cookies()
  const token = cookieStore.get("token")?.value
  let userId: string | null = null
  try {
    userId = token ? await resolveUserIdFromToken(token) : null
  } catch {
    userId = null
  }
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const services = await db.service.findMany({
    orderBy: { name: "asc" },
  })
  return NextResponse.json({ services })
}
