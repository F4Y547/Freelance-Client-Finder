import { db } from "@/lib/db"
import { ScrapedRow } from "./types"
import { dedupeRows, rowKey } from "./parse"

export const SCRAPER_PROVIDER_ID = "gmaps-scraper"

export interface IngestResult {
  created: number
  updated: number
  skipped: number
  total: number
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

function firstEmail(emails: string): string | null {
  if (!emails) return null
  const first = emails.split(/[,;]/)[0]?.trim()
  return first && first.includes("@") ? first : null
}

function parseCoordinate(value: string): number | null {
  if (!value) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function parseReviewCount(value: string): number | null {
  if (!value) return null
  const n = parseInt(value.replace(/[^\d]/g, ""), 10)
  return Number.isFinite(n) ? n : null
}

function parseAddress(address: string): {
  city: string | null
  region: string | null
  country: string | null
} {
  if (!address) return { city: null, region: null, country: null }
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return { city: null, region: null, country: null }
  if (parts.length === 1) return { city: parts[0], region: null, country: null }
  if (parts.length === 2) return { city: parts[0], region: parts[1], country: null }
  return {
    city: parts[parts.length - 3] || null,
    region: parts[parts.length - 2] || null,
    country: parts[parts.length - 1] || null,
  }
}

function providerBusinessIdFor(row: ScrapedRow): string {
  if (row.place_id) return row.place_id
  if (row.cid) return `cid-${row.cid}`
  return `na-${rowKey(row).replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`
}

async function ensureProvider(): Promise<string> {
  const provider = await db.businessProvider.upsert({
    where: { id: SCRAPER_PROVIDER_ID },
    update: { name: "Google Maps Scraper", type: "GOOGLE_MAPS_SCRAPER", isActive: true },
    create: {
      id: SCRAPER_PROVIDER_ID,
      name: "Google Maps Scraper",
      type: "GOOGLE_MAPS_SCRAPER",
      isActive: true,
    },
  })
  return provider.id
}

async function ensureCategory(name: string | null): Promise<string | null> {
  if (!name) return null
  const slug = slugify(name)
  if (!slug) return null
  const category = await db.businessCategory.upsert({
    where: { slug },
    update: {},
    create: { name, slug },
  })
  return category.id
}

const BATCH_SIZE = 50

export async function ingestScrapedRows(rows: ScrapedRow[]): Promise<IngestResult> {
  const unique = dedupeRows(rows)
  const providerId = await ensureProvider()

  const result: IngestResult = {
    created: 0,
    updated: 0,
    skipped: 0,
    total: unique.length,
  }

  const categoryCache = new Map<string, string | null>()

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE)

    const ids = batch.map(providerBusinessIdFor)
    const existing = await db.business.findMany({
      where: { providerId, providerBusinessId: { in: ids } },
      select: { providerBusinessId: true },
    })
    const existingSet = new Set(existing.map((e) => e.providerBusinessId))

    const ops = []
    for (let j = 0; j < batch.length; j++) {
      const row = batch[j]
      const providerBusinessId = ids[j]
      const { city, region, country } = parseAddress(row.address)
      const rating = parseCoordinate(row.review_rating)
      const reviewCount = parseReviewCount(row.review_count)

      const categoryKey = row.category || ""
      let categoryId: string | null
      if (categoryCache.has(categoryKey)) {
        categoryId = categoryCache.get(categoryKey)!
      } else {
        categoryId = await ensureCategory(row.category || null)
        categoryCache.set(categoryKey, categoryId)
      }

      const scrapedEmail = firstEmail(row.emails)

      ops.push(
        db.business.upsert({
          where: {
            providerId_providerBusinessId: { providerId, providerBusinessId },
          },
          update: {
            name: row.title,
            categoryId,
            // Business rows are shared across users while the leads pointing at
            // them are not. An absent CSV cell must not erase a contact detail
            // another user is relying on, so only overwrite when we have a value.
            ...(row.address ? { address: row.address } : {}),
            ...(row.phone ? { phone: row.phone } : {}),
            ...(row.website ? { website: row.website } : {}),
            ...(scrapedEmail ? { email: scrapedEmail } : {}),
            ...(row.link ? { sourceUrl: row.link } : {}),
            retrievedAt: new Date(),
            lastVerifiedAt: new Date(),
          },
          create: {
            providerId,
            providerBusinessId,
            name: row.title,
            categoryId,
            address: row.address || null,
            city,
            region,
            country,
            phone: row.phone || null,
            website: row.website || null,
            email: firstEmail(row.emails),
            rating,
            reviewCount,
            latitude: parseCoordinate(row.latitude),
            longitude: parseCoordinate(row.longitude),
            sourceUrl: row.link || null,
            retrievedAt: new Date(),
          },
        })
      )
    }

    await db.$transaction(ops)

    for (const id of ids) {
      if (existingSet.has(id)) result.updated++
      else result.created++
    }
  }

  return result
}
