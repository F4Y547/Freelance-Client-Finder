import { GeoCoords } from "./types"

const NOMINATIM_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/search"
const UA =
  process.env.NOMINATIM_USER_AGENT ||
  "freelance-client-finder/0.1 (local lead discovery; contact: self-hosted)"

const cache = new Map<string, GeoCoords>()
let lastCallAt = 0
let queue: Promise<unknown> = Promise.resolve()

export function parseCoordPair(input: string): GeoCoords | null {
  const parts = input.split(",").map((p) => p.trim())
  if (parts.length !== 2) return null
  const lat = Number(parts[0])
  const lon = Number(parts[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { lat: String(lat), lon: String(lon) }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function throttle(): Promise<void> {
  const run = queue.then(async () => {
    const sinceLast = Date.now() - lastCallAt
    if (sinceLast < 1000) await sleep(1000 - sinceLast)
    lastCallAt = Date.now()
  })
  queue = run.catch(() => {})
  await run
}

export async function geocodePlace(place: string): Promise<GeoCoords | null> {
  const key = place.trim().toLowerCase()
  if (!key) return null

  const cached = cache.get(key)
  if (cached) return cached

  // Nominatim allows ~1 req/sec — serialize outbound calls
  await throttle()

  const url = new URL(NOMINATIM_URL)
  url.searchParams.set("format", "json")
  url.searchParams.set("limit", "1")
  url.searchParams.set("q", place)

  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const hits = (await res.json()) as Array<{ lat: string; lon: string }>
    if (!hits.length) return null
    const coords: GeoCoords = { lat: hits[0].lat, lon: hits[0].lon }
    cache.set(key, coords)
    return coords
  } catch {
    return null
  }
}

/**
 * Resolve a user-entered location string to coordinates.
 * Accepts "lat, lon" pairs directly; otherwise geocodes via Nominatim.
 */
export async function resolveCoords(location: string): Promise<GeoCoords | null> {
  const direct = parseCoordPair(location)
  if (direct) return direct
  return geocodePlace(location)
}
