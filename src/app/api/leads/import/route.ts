import { resolveUserIdFromToken } from "@/lib/auth"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { captureRouteError } from "@/lib/sentry"
import {
  parseCsvLine as parseScraperCsvLine,
  splitCsvRecords,
} from "@/lib/scraper/parse"
import { IMPORT_PROVIDER_ID } from "@/lib/business-visibility"
import { consumeDailyQuota } from "@/lib/quota"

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

const importSchema = z.object({ csvData: z.string().min(1).max(2_000_000) })
const MAX_ROWS = 1000

function businessKey(userId: string, name: string, email: string | null, website: string | null, phone: string | null): string {
  const basis = (website || email || phone || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  return `${userId}:import-${basis}`
}

function normalizeIdentity(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim().toLowerCase()
  return trimmed.length > 0 ? trimmed : null
}

async function findExistingBusiness(
  userId: string,
  name: string,
  email: string | null,
  website: string | null,
  phone: string | null
) {
  const identifiers = [website, email, phone]
    .map(normalizeIdentity)
    .filter((value): value is string => value !== null)

  if (identifiers.length > 0) {
    const candidates = await db.business.findMany({
      where: {
        providerId: IMPORT_PROVIDER_ID,
        ownerId: userId,
        OR: identifiers.map((value) => ({
          OR: [
            { website: { contains: value } },
            { email: { contains: value } },
            { phone: { contains: value } },
          ],
        })),
      },
      select: { id: true, website: true, email: true, phone: true, ownerId: true },
      // Deterministic window: without an order the same file could match a
      // different candidate (or none) on a re-import and create a duplicate.
      orderBy: { createdAt: "asc" },
      take: 100,
    })

    const match = candidates.find((candidate) =>
      [candidate.website, candidate.email, candidate.phone].some((field) => {
        const normalized = normalizeIdentity(field)
        return normalized !== null && identifiers.includes(normalized)
      })
    )
    if (match) return { id: match.id }
  }

  return db.business.findFirst({
    where: {
      providerId: IMPORT_PROVIDER_ID,
      ownerId: userId,
      providerBusinessId: businessKey(userId, name, email, website, phone),
    },
    select: { id: true },
  })
}

// Reuse the scraper parser, which handles ""-escaped quotes. A local copy
// silently split `Acme, "Best", LLC` and fed a corrupted name into businessKey.
function parseCsvLine(line: string): string[] {
  return parseScraperCsvLine(line)
}

export async function POST(req: Request) {
  const userId = await getUserId()
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const body = await req.json()
    const { csvData } = importSchema.parse(body)

    // Quote-aware split: a naive split breaks a quoted field that contains
    // a line break into two corrupt records.
    const lines = splitCsvRecords(csvData)
    if (lines.length < 2) return NextResponse.json({ error: "CSV must have a header row and at least one data row" }, { status: 400 })
    if (lines.length - 1 > MAX_ROWS) {
      return NextResponse.json({ error: `CSV is limited to ${MAX_ROWS} rows` }, { status: 400 })
    }

    const quota = await consumeDailyQuota(userId, "lead", lines.length - 1)
    if (!quota.allowed) {
      return NextResponse.json(
        { error: `Daily lead limit reached (${quota.limit}). Upgrade your plan for more saved leads.` },
        { status: 429 }
      )
    }

    await db.businessProvider.upsert({
      where: { id: "import" },
      update: {},
      create: { id: "import", name: "CSV Import", type: "CUSTOM" },
    })

    const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase())
    const nameIdx = header.findIndex((h) => h.includes("name"))
    const emailIdx = header.findIndex((h) => h.includes("email"))
    const phoneIdx = header.findIndex((h) => h.includes("phone"))
    const websiteIdx = header.findIndex((h) => h.includes("website"))
    const categoryIdx = header.findIndex((h) => h.includes("category"))

    if (nameIdx === -1) return NextResponse.json({ error: "CSV must have a 'name' column" }, { status: 400 })

    let imported = 0
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i])
      const name = cols[nameIdx]
      if (!name) continue

      const email = emailIdx >= 0 ? cols[emailIdx] || null : null
      const phone = phoneIdx >= 0 ? cols[phoneIdx] || null : null
      const website = websiteIdx >= 0 ? cols[websiteIdx] || null : null
      const categoryName = categoryIdx >= 0 ? cols[categoryIdx] || null : null

      let categoryId: string | null = null
      if (categoryName) {
        const key = categoryName.trim().toLowerCase()
        const categories = await db.businessCategory.findMany({ select: { id: true, name: true } })
        const match = categories.find((c) => c.name.trim().toLowerCase() === key)
        if (match) categoryId = match.id
      }

      const provided = { name, email, phone, website, categoryId }
      const changes = Object.fromEntries(
        Object.entries(provided).filter(([, value]) => value !== null)
      )

      const providerBusinessId = businessKey(userId, name, email, website, phone)
      const existing = await findExistingBusiness(userId, name, email, website, phone)
      const business = existing
        ? // The extra ownerId predicate is a second line of defence: a row that
          // somehow loses its owner must never be mutated by another account.
          await db.business.update({
            where: { id: existing.id, ownerId: userId },
            data: changes,
          })
        : await db.business.create({
            data: {
              ...provided,
              providerId: IMPORT_PROVIDER_ID,
              providerBusinessId,
              ownerId: userId,
            },
          })

      const existingLead = await db.lead.findFirst({ where: { userId, businessId: business.id } })
      if (!existingLead) {
        await db.lead.create({
          data: {
            userId,
            businessId: business.id,
            status: "DRAFT",
            savedAt: new Date(),
          },
        })
      }

      if (!existingLead) imported++
    }

    return NextResponse.json({ imported })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0].message }, { status: 400 })
    captureRouteError(error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
