import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { resolveUserIdFromToken } from "@/lib/auth"
import { runCampaignDiscovery } from "@/lib/campaign-engine"
import { captureRouteError } from "@/lib/sentry"

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const cookieStore = await cookies()
  const userId = await resolveUserIdFromToken(cookieStore.get("token")?.value)
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  try {
    const result = await runCampaignDiscovery(userId, id)
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json(result)
  } catch (error) {
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
