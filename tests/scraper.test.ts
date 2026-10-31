describe("Scraper CSV parsing", () => {
  it("parses quoted lines with embedded commas", async () => {
    const { parseCsvLine } = await import("@/lib/scraper/parse")
    const cols = parseCsvLine('"John Doe", "123 Main St, Apt 4", "555-1234"')
    expect(cols).toEqual(["John Doe", "123 Main St, Apt 4", "555-1234"])
  })

  it("handles escaped double quotes", async () => {
    const { parseCsvLine } = await import("@/lib/scraper/parse")
    const cols = parseCsvLine('"He said ""hi""", next')
    expect(cols).toEqual(['He said "hi"', "next"])
  })

  it("maps raw CSV rows to ScrapedRow lead fields", async () => {
    const { toScrapedRows } = await import("@/lib/scraper/parse")
    const csv = [
      "title,phone,emails,website,category,address,review_rating,review_count,latitude,longitude,place_id,link",
      '"Spice Garden","+880-2-8712345","info@spice.com, alt@x.com",https://spice.com,restaurant,"123 Gulshan Ave, Dhaka, Bangladesh",4.5,128,23.79,90.40,ChIJabc123,https://maps.google.com/?cid=1',
    ].join("\n")

    const rows = toScrapedRows(csv)
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row.title).toBe("Spice Garden")
    expect(row.phone).toBe("+880-2-8712345")
    expect(row.emails).toBe("info@spice.com, alt@x.com")
    expect(row.address).toBe("123 Gulshan Ave, Dhaka, Bangladesh")
    expect(row.review_rating).toBe("4.5")
    expect(row.review_count).toBe("128")
    expect(row.place_id).toBe("ChIJabc123")
    expect(row.latitude).toBe("23.79")
  })

  it("returns empty array for header-only CSV", async () => {
    const { toScrapedRows } = await import("@/lib/scraper/parse")
    expect(toScrapedRows("title,phone\n")).toEqual([])
    expect(toScrapedRows("")).toEqual([])
  })
})

describe("CSV record splitting", () => {
  it("keeps a quoted field containing a newline in one record", async () => {
    const { splitCsvRecords } = await import("@/lib/scraper/parse")
    const csv = 'name,address\n"Acme","Line 1\nLine 2"\n"Beta","Plain"'
    expect(splitCsvRecords(csv)).toEqual([
      "name,address",
      '"Acme","Line 1\nLine 2"',
      '"Beta","Plain"',
    ])
  })

  it("handles CRLF line endings without leaking carriage returns", async () => {
    const { splitCsvRecords } = await import("@/lib/scraper/parse")
    const csv = "name,phone\r\nAcme,123\r\nBeta,456\r\n"
    expect(splitCsvRecords(csv)).toEqual(["name,phone", "Acme,123", "Beta,456"])
  })

  it("does not split on a newline inside escaped quotes", async () => {
    const { splitCsvRecords } = await import("@/lib/scraper/parse")
    const csv = 'note\n"He said ""hi""\nand left"'
    expect(splitCsvRecords(csv)).toEqual(['note', '"He said ""hi""\nand left"'])
  })

  it("feeds multi-line records through parseCsv as one row", async () => {
    const { parseCsv } = await import("@/lib/scraper/parse")
    const csv = 'name,notes\n"Acme","first line\nsecond line"\n"Beta","ok"'
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(2)
    expect(rows[0].notes).toBe("first line\nsecond line")
    expect(rows[1].name).toBe("Beta")
  })
})

describe("Scraper row dedupe", () => {
  const base = {
    title: "Biz",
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

  it("dedupes by place_id", async () => {
    const { dedupeRows } = await import("@/lib/scraper/parse")
    const rows = dedupeRows([
      { ...base, place_id: "p1" },
      { ...base, place_id: "p1" },
      { ...base, place_id: "p2" },
    ])
    expect(rows).toHaveLength(2)
  })

  it("falls back to name+address when place_id missing", async () => {
    const { dedupeRows } = await import("@/lib/scraper/parse")
    const rows = dedupeRows([
      { ...base, address: "12 Main St" },
      { ...base, address: "12 main   st" },
    ])
    expect(rows).toHaveLength(1)
  })

  it("skips rows without a title", async () => {
    const { dedupeRows } = await import("@/lib/scraper/parse")
    expect(dedupeRows([{ ...base, title: "" }])).toHaveLength(0)
  })
})

describe("Scraper geocoding helpers", () => {
  it("parses valid lat, lon pairs", async () => {
    const { parseCoordPair } = await import("@/lib/scraper/geocode")
    expect(parseCoordPair("30.2672, -97.7431")).toEqual({
      lat: "30.2672",
      lon: "-97.7431",
    })
  })

  it("rejects non-coordinate strings", async () => {
    const { parseCoordPair } = await import("@/lib/scraper/geocode")
    expect(parseCoordPair("Denver, CO")).toBeNull()
    expect(parseCoordPair("999, 0")).toBeNull()
    expect(parseCoordPair("23.8103")).toBeNull()
  })
})

describe("Scraper job builder", () => {
  it("builds a valid job body with required fields", async () => {
    const { buildJobRequest } = await import("@/lib/scraper/client")
    const body = buildJobRequest({
      keywords: ["dentists in Denver CO"],
      coords: { lat: "39.7392", lon: "-104.9903" },
      depth: 5,
      email: true,
      maxTime: 600,
    })
    expect(body.keywords).toEqual(["dentists in Denver CO"])
    expect(body.lat).toBe("39.7392")
    expect(body.lon).toBe("-104.9903")
    expect(body.depth).toBe(5)
    expect(body.email).toBe(true)
    expect(body.max_time).toBe(600)
    expect(body.fast_mode).toBe(false)
  })

  it("attaches proxies from SCRAPER_PROXIES env", async () => {
    process.env.SCRAPER_PROXIES = "socks5://user:pass@host:9050, http://p2:8080"
    const { buildJobRequest } = await import("@/lib/scraper/client")
    const body = buildJobRequest({
      keywords: ["k"],
      coords: { lat: "1", lon: "2" },
      depth: 5,
      email: false,
      maxTime: 300,
    })
    expect(body.proxies).toEqual(["socks5://user:pass@host:9050", "http://p2:8080"])
    delete process.env.SCRAPER_PROXIES
  })
})

describe("Scraper ingest email parsing", () => {
  it("exposes ingest function", async () => {
    const { ingestScrapedRows, SCRAPER_PROVIDER_ID } = await import(
      "@/lib/scraper/ingest"
    )
    expect(typeof ingestScrapedRows).toBe("function")
    expect(SCRAPER_PROVIDER_ID).toBe("gmaps-scraper")
  })
})
