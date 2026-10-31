export function parseJsonSafe<T = unknown>(value: string | null | undefined): T | null {
  if (!value) return null
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

export function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== "string" || !value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return [value]
  }
}

export function parseNumberRecord(value: string | null | undefined): Record<string, number> {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).map(([k, v]) => [k, typeof v === "number" ? v : Number(v) || 0])
    )
  } catch {
    return {}
  }
}

export function escapeCsvValue(value: unknown): string {
  let str = String(value ?? "")
  // Leading spaces/tabs before a formula char still execute in spreadsheets
  // (" =cmd"), so allow optional whitespace in front of the guard.
  if (/^[ \t\r]*[=+\-@]/.test(str)) {
    str = `'${str}`
  }
  // A bare \r splits the record too (rows are joined with \n), so quote it.
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

const EARTH_RADIUS_KM = 6371

export function safeFilename(value: string, fallback = "export"): string {
  const cleaned = value
    .replace(/[\r\n\t]/g, " ")
    .replace(/["\\]/g, "")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 80)
  return cleaned.length > 0 ? cleaned : fallback
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

// A falsy check here would turn a real 0 rating into "no rating".
export function toNumberOrNull(
  value: number | string | { toString(): string } | null | undefined
): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = typeof value === "number" ? value : Number(value.toString())
  return Number.isNaN(parsed) ? null : parsed
}

export function formatDateOnly(value: string | Date | null | undefined): string {  if (!value) return ""
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return ""
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    return formatDateOnly(date)
  }
  return date.toLocaleString()
}

export function monthKey(date: Date): string {  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
}

export function lastMonthKeys(count: number, now: Date = new Date()): string[] {
  const keys: string[] = []
  for (let i = count - 1; i >= 0; i--) {
    keys.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)))
  }
  return keys
}

export function countByStatus<T extends { status: string }>(items: T[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of items) {
    counts[item.status] = (counts[item.status] ?? 0) + 1
  }
  return counts
}
