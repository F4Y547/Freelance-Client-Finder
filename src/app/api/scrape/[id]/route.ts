import { resolveUserIdFromToken } from "@/lib/auth"
import { captureRouteError } from "@/lib/sentry"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { ScraperUnavailableError, deleteJob, getJob } from "@/lib/scraper"
import { db } from "@/lib/db"

async function getUserId() {
  const cookieStore = await cookies()
  const token = cookieStore.get("token")?.value
  if (!token) return null
  try {
    return resolveUserIdFromToken(token)
  } catch {
    return null
  }
}

async function ownsJob(id: string, userId: string): Promise<boolean> {
  const record = await db.scrapeJob.findFirst({ where: { id, userId }, select: { id: true } })
  return record !== null
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  // Jobs live in a shared external scraper, so ownership is enforced here.
  if (!(await ownsJob(id, userId))) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }

  try {
    const job = await getJob(id)
    await db.scrapeJob.updateMany({
      where: { id, userId },
      data: { status: job.status },
    })
    return NextResponse.json({ jobId: job.id, status: job.status, name: job.name })
  } catch (error) {
    if (error instanceof ScraperUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    captureRouteError(error)
    const message = error instanceof Error ? error.message : "Internal server error"
    const status = message.includes("not found") ? 404 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  // Without this, any signed-in user could delete another tenant's in-flight job.
  if (!(await ownsJob(id, userId))) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }

  try {
    await deleteJob(id)
    await db.scrapeJob.updateMany({ where: { id, userId }, data: { status: "DELETED" } })
    return NextResponse.json({ deleted: true })
  } catch (error) {
    if (error instanceof ScraperUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    captureRouteError(error)
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
