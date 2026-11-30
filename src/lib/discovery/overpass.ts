import { db } from "../db"
import { haversineKm } from "../format"
import { resolveCoords } from "../scraper/geocode"

const OVERPASS_URL = "https://overpass-api.de/api/interpreter"
const PROVIDER_ID = "overpass"
const MAX_RESULTS = 100

export interface OverpassSearchInput {
  location: string
  radiusKm: number
  categories?: string[]
  limit?: number
}

/**
 * Second permitted discovery source: the public OpenStreetMap Overpass API.
 * Only public, non-personal business tags are requested. No simulated rows.
 */
export async function discoverOverpassBusinesses(input: OverpassSearchInput) {
  const coords = await resolveCoords(input.location)
  if (!coords) return { error: "Could not resolve that location" as const, status: 400 as const }

  const lat = Number(coords.lat)
  const lon = Number(coords.lon)
  const radius = Math.min(Math.max(input.radiusKm, 1), 50)
  const limit = Math.min(Math.max(input.limit ?? 50, 1), MAX_RESULTS)
  const names = (input.categories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean).slice(0, 8)

  const filters = names.length > 0
    ? names.map((name) => `nwr["name"~"${name.replace(/["\\]/g, "")}",i](around:${radius * 1000},${lat},${lon});`).join("\n")
    : `nwr["name"]["shop"](around:${radius * 1000},${lat},${lon});\n      nwr["name"]["amenity"="restaurant"](around:${radius * 1000},${lat},${lon});`

  const query = `[out:json][timeout:25];\n(${filters}\n);\nout center ${limit};`

  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "ClientFinder/1.0 (public business discovery)" },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  })
  if (!response.ok) return { error: `Overpass returned ${response.status}` as const, status: 502 as const }

  const payload = await response.json() as {
    elements?: Array<{
      id: number
      type: string
      lat?: number
      lon?: number
      center?: { lat: number; lon: number }
      tags?: Record<string, string>
    }>
  }

  await db.businessProvider.upsert({
    where: { id: PROVIDER_ID },
    update: {},
    create: { id: PROVIDER_ID, name: "OpenStreetMap Overpass", type: "OSM" },
  })

  let created = 0
  let updated = 0
  let skipped = 0

  for (const element of (payload.elements ?? []).slice(0, limit)) {
    const tags = element.tags ?? {}
    const name = tags.name?.trim()
    if (!name) {
      skipped++
      continue
    }
    const elementLat = element.lat ?? element.center?.lat
    const elementLon = element.lon ?? element.center?.lon
    if (elementLat == null || elementLon == null) {
      skipped++
      continue
    }
    if (haversineKm(lat, lon, elementLat, elementLon) > radius) {
      skipped++
      continue
    }
    const website = tags.website || tags["contact:website"] || null
    const phone = tags.phone || tags["contact:phone"] || null
    const categoryName = tags.shop || tags.amenity || tags.office || "Business"
    const category = await db.businessCategory.upsert({
      where: { slug: `osm-${categoryName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` },
      update: {},
      create: {
        name: categoryName,
        slug: `osm-${categoryName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      },
    })

    const providerBusinessId = `${element.type}-${element.id}`
    const existing = await db.business.findUnique({
      where: { providerId_providerBusinessId: { providerId: PROVIDER_ID, providerBusinessId } },
      select: { id: true },
    })
    const data = {
      name,
      website,
      phone,
      email: tags.email || tags["contact:email"] || null,
      address: [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ") || null,
      city: tags["addr:city"] || null,
      region: tags["addr:state"] || null,
      postalCode: tags["addr:postcode"] || null,
      latitude: elementLat,
      longitude: elementLon,
      categoryId: category.id,
      sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      retrievedAt: new Date(),
    }
    if (existing) {
      await db.business.update({ where: { id: existing.id }, data })
      updated++
    } else {
      await db.business.create({
        data: { providerId: PROVIDER_ID, providerBusinessId, ...data },
      })
      created++
    }
  }

  return { created, updated, skipped, source: "overpass" }
}
