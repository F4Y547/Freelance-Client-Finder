export {}

const originalFetch = global.fetch

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

const fetchMock = () => global.fetch as unknown as jest.Mock

function loadGeocode() {
  jest.resetModules()
  return require("@/lib/scraper/geocode")
}

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue(jsonResponse([{ lat: "23.81", lon: "90.41" }])) as unknown as typeof fetch
})

afterAll(() => {
  global.fetch = originalFetch
})

describe("coordinate pairs bypass the geocoder", () => {
  it("accepts a lat, lon pair", () => {
    const { parseCoordPair } = loadGeocode()
    expect(parseCoordPair("23.8103, 90.4125")).toEqual({ lat: "23.8103", lon: "90.4125" })
    expect(parseCoordPair("  -33.8688 , 151.2093 ")).toEqual({ lat: "-33.8688", lon: "151.2093" })
  })

  it("rejects malformed or out-of-range pairs", () => {
    const { parseCoordPair } = loadGeocode()
    expect(parseCoordPair("23.8103")).toBeNull()
    expect(parseCoordPair("abc, def")).toBeNull()
    expect(parseCoordPair("200, 300")).toBeNull()
    expect(parseCoordPair("")).toBeNull()
  })

  it("does not call the geocoding service for a coordinate pair", async () => {
    const { resolveCoords } = loadGeocode()
    const coords = await resolveCoords("23.8103, 90.4125")
    expect(coords).toEqual({ lat: "23.8103", lon: "90.4125" })
    expect(fetchMock()).not.toHaveBeenCalled()
  })
})

describe("geocoding service is rate limited", () => {
  it("sends the user agent and the queried place", async () => {
    const { geocodePlace } = loadGeocode()
    await geocodePlace("Dhaka")

    expect(fetchMock()).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock().mock.calls[0]
    expect(url).toContain("q=Dhaka")
    expect(init.headers["User-Agent"]).toEqual(expect.any(String))
  })

  it("caches repeated lookups", async () => {
    const { geocodePlace } = loadGeocode()
    await geocodePlace("Dhaka")
    await geocodePlace("Dhaka")
    await geocodePlace("  dhaka  ")

    expect(fetchMock()).toHaveBeenCalledTimes(1)
  })

  it("serializes concurrent lookups so bursts are spaced out", async () => {
    const { geocodePlace } = loadGeocode()
    const started = Date.now()

    await Promise.all([
      geocodePlace("Dhaka"),
      geocodePlace("Rangpur"),
      geocodePlace("Chattogram"),
    ])

    const elapsed = Date.now() - started
    expect(fetchMock()).toHaveBeenCalledTimes(3)
    expect(elapsed).toBeGreaterThanOrEqual(1900)
  }, 15_000)

  it("returns null when the service has no result", async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse([])) as unknown as typeof fetch
    const { geocodePlace } = loadGeocode()
    expect(await geocodePlace("Nowhere At All")).toBeNull()
  })

  it("returns null when the service errors", async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response("nope", { status: 500 })) as unknown as typeof fetch
    const { geocodePlace } = loadGeocode()
    expect(await geocodePlace("Broken")).toBeNull()
  })

  it("returns null when the request throws", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network")) as unknown as typeof fetch
    const { geocodePlace } = loadGeocode()
    expect(await geocodePlace("Boom")).toBeNull()
  })

  it("does not cache a failed lookup", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network")) as unknown as typeof fetch
    const { geocodePlace } = loadGeocode()
    await geocodePlace("Flaky")
    expect(fetchMock()).toHaveBeenCalledTimes(1)
  })
})
