import { resolveUserIdFromToken } from "@/lib/auth"
import { captureRouteError } from "@/lib/sentry"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import {
  ScraperUnavailableError,
  buildJobRequest,
  createJob,
  hasActiveJob,
  healthCheck,
  resolveCoords,
} from "@/lib/scraper"
import { db } from "@/lib/db"

const scrapeSchema = z.object({
  keywords: z.array(z.string().trim().min(1)).min(1).max(20),
  location: z.string().trim().min(1),
  depth: z.number().int().min(1).max(20).default(5),
  email: z.boolean().default(true),
  maxTime: z.number().int().min(30).max(900).default(600),
  radius: z.number().int().min(100).max(50000).default(10000),
})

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

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const input = scrapeSchema.parse(body)

    const up = await healthCheck()
    if (!up) {
      return NextResponse.json(
        {
          error:
            "Google Maps scraper is not running. Start it with: npm run scraper:up",
        },
        { status: 503 }
      )
    }

    if (await hasActiveJob()) {
      return NextResponse.json(
        { error: "A scrape job is already running. One job at a time — wait for it to finish." },
        { status: 409 }
      )
    }

    const coords = await resolveCoords(input.location)
    if (!coords) {
      return NextResponse.json(
        { error: `Could not resolve coordinates for "${input.location}"` },
        { status: 400 }
      )
    }

    const job = await createJob(
      buildJobRequest({
        keywords: input.keywords,
        coords,
        depth: input.depth,
        email: input.email,
        maxTime: input.maxTime,
        radius: input.radius,
      })
    )

    // The scraper is a single shared queue with no notion of an owner, so
    // record who started this job. Without it, any authenticated user could
    // poll, ingest, or delete someone else's job by id.
    await db.scrapeJob.upsert({
      where: { id: job.id },
      update: { userId, status: "RUNNING" },
      create: { id: job.id, userId, status: "RUNNING" },
    })

    const warning =
      input.depth >= 15 || input.keywords.length >= 10
        ? "Large scrape: back-to-back high-depth jobs without proxies can temporarily rate-limit your IP."
        : undefined

    return NextResponse.json({ jobId: job.id, coords, warning })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    }
    if (error instanceof ScraperUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    captureRouteError(error)
    const message = error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
