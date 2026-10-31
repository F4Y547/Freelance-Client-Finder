import { formatDateOnly, formatDateTime } from "@/lib/format"

const ORIGINAL_TZ = process.env.TZ

function inTimezone(tz: string, run: () => void) {
  const previous = process.env.TZ
  process.env.TZ = tz
  try {
    run()
  } finally {
    process.env.TZ = previous
  }
}

afterAll(() => {
  process.env.TZ = ORIGINAL_TZ
})

describe("date-only values do not shift a day", () => {
  const midnightUtc = "2026-01-15T00:00:00.000Z"

  it.each(["America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Dhaka", "Pacific/Auckland"])(
    "renders the same calendar day in %s",
    (tz) => {
      inTimezone(tz, () => {
        const formatted = formatDateOnly(midnightUtc)
        expect(formatted).toContain("15")
        expect(formatted).toContain("Jan")
        expect(formatted).toContain("2026")
      })
    }
  )

  it("does not show the previous day for a date stored at UTC midnight", () => {
    inTimezone("America/New_York", () => {
      expect(formatDateOnly(midnightUtc)).toBe("Jan 15, 2026")
    })
  })

  it("handles a date at the end of the month", () => {
    inTimezone("America/Los_Angeles", () => {
      expect(formatDateOnly("2026-01-01T00:00:00.000Z")).toBe("Jan 1, 2026")
      expect(formatDateOnly("2026-01-31T00:00:00.000Z")).toBe("Jan 31, 2026")
    })
  })

  it("returns an empty string for missing or invalid values", () => {
    expect(formatDateOnly(null)).toBe("")
    expect(formatDateOnly(undefined)).toBe("")
    expect(formatDateOnly("")).toBe("")
    expect(formatDateOnly("not-a-date")).toBe("")
  })

  it("accepts a Date object", () => {
    expect(formatDateOnly(new Date("2026-03-09T00:00:00.000Z"))).toContain("9")
  })
})

describe("timestamps keep their time", () => {
  it("shows the time when the value has one", () => {
    const withTime = "2026-01-15T14:30:00.000Z"
    const formatted = formatDateTime(withTime)
    expect(formatted).not.toBe(formatDateOnly(withTime))
    expect(formatted.length).toBeGreaterThan(0)
  })

  it("renders a midnight-UTC value as a plain date", () => {
    expect(formatDateTime("2026-01-15T00:00:00.000Z")).toBe(formatDateOnly("2026-01-15T00:00:00.000Z"))
  })

  it("returns an empty string for missing values", () => {
    expect(formatDateTime(null)).toBe("")
    expect(formatDateTime("nope")).toBe("")
  })
})
