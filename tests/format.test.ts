import {
  parseStringArray,
  parseNumberRecord,
  escapeCsvValue,
  haversineKm,
  monthKey,
  lastMonthKeys,
  countByStatus,
} from "@/lib/format"

describe("parseStringArray", () => {
  it("parses a JSON array string", () => {
    expect(parseStringArray('["Coffee Shop","Restaurant"]')).toEqual(["Coffee Shop", "Restaurant"])
  })

  it("passes through arrays", () => {
    expect(parseStringArray(["a", "b"])).toEqual(["a", "b"])
  })

  it("returns empty for null, undefined and empty string", () => {
    expect(parseStringArray(null)).toEqual([])
    expect(parseStringArray(undefined)).toEqual([])
    expect(parseStringArray("")).toEqual([])
  })

  it("returns empty for a JSON object", () => {
    expect(parseStringArray('{"a":1}')).toEqual([])
  })

  it("treats a plain string as a single entry", () => {
    expect(parseStringArray("cafe")).toEqual(["cafe"])
  })
})

describe("parseNumberRecord", () => {
  it("parses numeric values", () => {
    expect(parseNumberRecord('{"serviceRelevance":20,"contactability":5}')).toEqual({
      serviceRelevance: 20,
      contactability: 5,
    })
  })

  it("coerces numeric strings and rejects junk", () => {
    expect(parseNumberRecord('{"a":"7","b":"x"}')).toEqual({ a: 7, b: 0 })
  })

  it("returns empty for malformed or non-object JSON", () => {
    expect(parseNumberRecord("not json")).toEqual({})
    expect(parseNumberRecord("[1,2]")).toEqual({})
    expect(parseNumberRecord(null)).toEqual({})
  })
})

describe("escapeCsvValue", () => {
  it("quotes values containing commas, quotes or newlines", () => {
    expect(escapeCsvValue("Acme, Inc")).toBe('"Acme, Inc"')
    expect(escapeCsvValue('He said "hi"')).toBe('"He said ""hi"""')
    expect(escapeCsvValue("line1\nline2")).toBe('"line1\nline2"')
  })

  it("neutralizes spreadsheet formulas", () => {
    expect(escapeCsvValue('=HYPERLINK("http://evil","x")')).toBe(
      '"\'=HYPERLINK(""http://evil"",""x"")"'
    )
    expect(escapeCsvValue("+1+1")).toBe("'+1+1")
    expect(escapeCsvValue("-2")).toBe("'-2")
    expect(escapeCsvValue("@SUM(A1)")).toBe("'@SUM(A1)")
  })

  it("leaves safe values untouched and handles nullish input", () => {
    expect(escapeCsvValue("Acme Dental")).toBe("Acme Dental")
    expect(escapeCsvValue(null)).toBe("")
    expect(escapeCsvValue(undefined)).toBe("")
  })
})

describe("haversineKm", () => {
  it("returns 0 for identical points", () => {
    expect(haversineKm(23.81, 90.41, 23.81, 90.41)).toBe(0)
  })

  it("matches a known distance (Dhaka to Austin is ~14,000km)", () => {
    const d = haversineKm(23.81, 90.41, 30.2672, -97.7431)
    expect(d).toBeGreaterThan(13000)
    expect(d).toBeLessThan(15000)
  })

  it("computes short distances plausibly", () => {
    const d = haversineKm(30.2672, -97.7431, 30.28, -97.75)
    expect(d).toBeGreaterThan(1)
    expect(d).toBeLessThan(3)
  })
})

describe("month helpers", () => {
  it("formats month keys zero-padded", () => {
    expect(monthKey(new Date(2026, 0, 15))).toBe("2026-01")
    expect(monthKey(new Date(2026, 11, 31))).toBe("2026-12")
  })

  it("returns the last N months ending with the current month", () => {
    expect(lastMonthKeys(3, new Date(2026, 2, 10))).toEqual(["2026-01", "2026-02", "2026-03"])
    expect(lastMonthKeys(6, new Date(2026, 0, 5))).toEqual([
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
    ])
  })
})

describe("countByStatus", () => {
  it("counts occurrences per status", () => {
    expect(
      countByStatus([{ status: "DRAFT" }, { status: "WON" }, { status: "WON" }])
    ).toEqual({ DRAFT: 1, WON: 2 })
  })

  it("returns an empty record for no items", () => {
    expect(countByStatus([])).toEqual({})
  })
})
