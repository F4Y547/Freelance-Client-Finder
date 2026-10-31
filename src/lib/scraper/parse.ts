import { ScrapedRow } from "./types"

const EMPTY_ROW: ScrapedRow = {
  title: "",
  phone: "",
  emails: "",
  website: "",
  category: "",
  address: "",
  review_rating: "",
  review_count: "",
  latitude: "",
  longitude: "",
  place_id: "",
  cid: "",
  link: "",
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ""
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim())
      current = ""
    } else {
      current += char
    }
  }
  result.push(current.trim())
  return result
}

/**
 * Split CSV text into logical records on newlines that are NOT inside a
 * quoted field. A naive split breaks any quoted value containing a line
 * break (addresses, notes) into two corrupt records.
 */
export function splitCsvRecords(text: string): string[] {
  const records: string[] = []
  let current = ""
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"') {
      // "" inside a quoted field escapes a quote; two toggles keep the state.
      if (inQuotes && text[i + 1] === '"') {
        current += '""'
        i++
      } else {
        inQuotes = !inQuotes
        current += char
      }
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && text[i + 1] === "\n") i++
      if (current.trim().length > 0) records.push(current)
      current = ""
    } else {
      current += char
    }
  }
  if (current.trim().length > 0) records.push(current)
  return records
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines = splitCsvRecords(text)
  if (lines.length < 2) return []
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim())
  const rows: Record<string, string>[] = []
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i])
    const row: Record<string, string> = {}
    header.forEach((h, idx) => {
      row[h] = cols[idx] ?? ""
    })
    rows.push(row)
  }
  return rows
}

function pick(row: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key]
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim()
    }
  }
  return ""
}

export function toScrapedRows(csv: string): ScrapedRow[] {
  return parseCsv(csv).map((row) => ({
    ...EMPTY_ROW,
    title: pick(row, "title", "name"),
    phone: pick(row, "phone"),
    emails: pick(row, "emails", "email"),
    website: pick(row, "website"),
    category: pick(row, "category"),
    address: pick(row, "address", "complete_address"),
    review_rating: pick(row, "review_rating", "rating"),
    review_count: pick(row, "review_count"),
    latitude: pick(row, "latitude"),
    longitude: pick(row, "longitude"),
    place_id: pick(row, "place_id"),
    cid: pick(row, "cid"),
    link: pick(row, "link"),
  }))
}

function normalizeKeyPart(value: string): string {
  return value.toLowerCase().trim().replace(/\s+/g, "-").replace(/-+/g, "-")
}

export function rowKey(row: ScrapedRow): string {
  if (row.place_id) return `pid:${row.place_id}`
  if (row.cid) return `cid:${row.cid}`
  return `na:${normalizeKeyPart(row.title)}|${normalizeKeyPart(row.address)}`
}

export function dedupeRows(rows: ScrapedRow[]): ScrapedRow[] {
  const seen = new Set<string>()
  const out: ScrapedRow[] = []
  for (const row of rows) {
    if (!row.title) continue
    const key = rowKey(row)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}
