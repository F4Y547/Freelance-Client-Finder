import { resolveUserIdFromToken } from "@/lib/auth"
import { captureRouteError } from "@/lib/sentry"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import {
  CsvTooLargeError,
  ScraperUnavailableError,
  deleteJob,
  downloadCsv,
  getJob,
  ingestScrapedRows,
  toScrapedRows,
} from "@/lib/scraper"
import { isSuccessStatus } from "@/lib/scraper/types"
import { db } from "@/lib/db"

const ingestSchema = z.object({
  // Default to keeping the job: deleting it after ingest destroys the only
  // record of what was imported, and leaves no way to re-import.
  cleanup: z.boolean().default(false),
})

// A single ingest must not try to load an unbounded CSV into memory.
const MAX_ROWS_PER_INGEST = 5000
// Byte cap checked against Content-Length before the CSV is buffered; the
// row count above stays as the backstop for chunked responses without a header.
const MAX_CSV_BYTES = 10 * 1024 * 1024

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

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  // The scraper is a single shared queue with no owner concept, so any signed-in
  // user could otherwise ingest (and by default delete) another tenant's job.
  const owned = await db.scrapeJob.findFirst({ where: { id, userId }, select: { id: true } })
  if (!owned) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 })
  }

  let input: z.infer<typeof ingestSchema>
  try {
    const body = await req.json().catch(() => ({}))
    input = ingestSchema.parse(body)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  try {
    const job = await getJob(id)
    if (!isSuccessStatus(job.status)) {
      return NextResponse.json(
        { error: `Job is not ready (status: ${job.status})` },
        { status: 409 }
      )
    }

    const csv = await downloadCsv(id, MAX_CSV_BYTES)
    const rows = toScrapedRows(csv)
    if (rows.length > MAX_ROWS_PER_INGEST) {
      return NextResponse.json(
        {
          error: `This job returned ${rows.length} rows, above the ${MAX_ROWS_PER_INGEST}-row ingest limit. Re-run with fewer keywords or a lower depth.`,
        },
        { status: 413 }
      )
    }
    const result = await ingestScrapedRows(rows)

    if (input.cleanup) {
      try {
        await deleteJob(id)
      } catch {
        // non-fatal: results stay on the scraper volume
      }
    }

    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof CsvTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 })
    }
    if (error instanceof ScraperUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    captureRouteError(error)
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
