"use client"
import { useState, useCallback, useEffect, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import dynamic from "next/dynamic"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/toast"
import { useLatestRequest } from "@/hooks/useLatestRequest"
import {
  Search,
  MapPin,
  Filter,
  Map,
  List,
  Download,
  X,
  Radar,
} from "lucide-react"
import { ScrapeDialog } from "@/components/scrape-dialog"
import { BusinessList, type Business } from "@/components/find-clients/business-list"

const BusinessMap = dynamic(() => import("@/components/business-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-gray-50">
      <Skeleton className="h-full w-full" />
    </div>
  ),
})

const CATEGORIES = [
  "All Categories",
  "Restaurant",
  "Hotel",
  "Retail Store",
  "Healthcare Clinic",
  "Dental Clinic",
  "Gym & Fitness",
  "Beauty Salon",
  "Real Estate Agency",
  "Law Firm",
  "Technology Company",
  "Coffee Shop",
]

async function searchBusinesses(filters: Record<string, unknown>) {
  const res = await fetch("/api/business-search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(filters),
  })
  if (!res.ok) throw new Error("Search failed")
  return (await res.json()) as {
    businesses: Business[]
    total: number
    locationResolved: boolean
  }
}

export default function FindClientsPage() {
  // useSearchParams requires a Suspense boundary when the route is prerendered.
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading…</div>}>
      <FindClientsInner />
    </Suspense>
  )
}

function FindClientsInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const locationParam = searchParams.get("location")
  const { addToast } = useToast()
  const track = useLatestRequest()
  const [searchQuery, setSearchQuery] = useState("Dhaka")
  const [selectedCategory, setSelectedCategory] = useState("All Categories")
  const [radius, setRadius] = useState("10")
  const [minScore, setMinScore] = useState("0")
  const [hasWebsite, setHasWebsite] = useState(false)
  const [hasEmail, setHasEmail] = useState(false)
  const [hasPhone, setHasPhone] = useState(false)
  const [minRating, setMinRating] = useState("")
  const [viewMode, setViewMode] = useState<"list" | "map">("list")
  const [businesses, setBusinesses] = useState<Business[]>([])
const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [total, setTotal] = useState(0)
  const [scrapeOpen, setScrapeOpen] = useState(false)

  const scrapeInitialKeyword =
    selectedCategory !== "All Categories"
      ? `${selectedCategory} in ${searchQuery}`.trim()
      : searchQuery.trim()

  const handleMarkerClick = useCallback((id: string) => {
    setViewMode("list")
    setTimeout(() => {
      const el = document.getElementById(`business-${id}`)
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" })
        el.classList.add("ring-2", "ring-blue-500")
        setTimeout(() => el.classList.remove("ring-2", "ring-blue-500"), 2000)
      }
    }, 100)
  }, [])

  const clearFilters = () => {
    setHasWebsite(false)
    setHasEmail(false)
    setHasPhone(false)
    setMinRating("")
  }

  const handleSearch = async (locationOverride?: string) => {
    const location = (locationOverride ?? searchQuery).trim()
    if (!location) {
      addToast({ title: "Enter a location", variant: "error" })
      return
    }
    if (locationOverride) setSearchQuery(location)
    // A stale error from a failed initial load must not mask a new search.
    setLoadError(null)
    const request = track()
    setLoading(true)
    try {
      const data = await searchBusinesses({
        location,
        radius: parseInt(radius),
        categories: selectedCategory !== "All Categories" ? [selectedCategory] : [],
        minScore: parseInt(minScore),
        sortBy: "score",
        page: 1,
        pageSize: 50,
        hasWebsite,
        hasEmail,
        hasPhone,
        minRating: minRating ? parseInt(minRating) : undefined,
      })
      if (!request.isLatest()) return
      setBusinesses(data.businesses || [])
      setTotal(data.total || 0)
      if (data.locationResolved === false) {
        addToast({
          title: `Couldn't resolve "${location}" — showing all businesses`,
          variant: "default",
        })
      }
    } catch {
      addToast({ title: "Search failed", variant: "error" })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // Defaulting to "" (which the guard below rejects) keeps the captured
    // value non-null for TypeScript inside the hoisted function declaration.
    const location = locationParam ?? ""
    if (!location) return
    // Keyed on the search param (not mount): the header search pushes a new
    // ?location= onto this same route, which re-renders without remounting.
    async function loadLocationSearch() {
      const request = track()
      setSearchQuery(location)
      setLoadError(null)
      setLoading(true)
      try {
        const data = await searchBusinesses({
          location,
          radius: 10,
          categories: [],
          minScore: 0,
          sortBy: "score",
          page: 1,
          pageSize: 50,
        })
        // Never let a superseded request overwrite newer results.
        if (!request.isLatest()) return
        setBusinesses(data.businesses || [])
        setTotal(data.total || 0)
        setLoadError(null)
      } catch {
        // Never present a failed load as "no businesses found here".
        if (request.isLatest()) setLoadError("Couldn't load businesses for that search.")
      } finally {
        if (request.isLatest()) setLoading(false)
      }
    }
    loadLocationSearch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationParam])

  const handleSaveLead = async (businessId: string) => {
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId }),
      })
      if (res.ok) {
        addToast({ title: "Lead saved", variant: "success" })
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Failed to save", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to save lead", variant: "error" })
    }
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-4">
      <h1 className="sr-only">Find Clients</h1>
      <div className="w-72 flex-shrink-0 overflow-y-auto">
        <Card className="h-full">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Filter className="h-5 w-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="find-clients-location">Location</Label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  id="find-clients-location"
                  aria-label="Search location"
                  placeholder="Search location..."
                  className="pl-10"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="find-clients-radius">Radius</Label>
              <Select value={radius} onValueChange={setRadius}>
                <SelectTrigger id="find-clients-radius" aria-label="Search radius"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">5 km</SelectItem>
                  <SelectItem value="10">10 km</SelectItem>
                  <SelectItem value="15">15 km</SelectItem>
                  <SelectItem value="20">20 km</SelectItem>
                  <SelectItem value="50">50 km</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="find-clients-category">Category</Label>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger id="find-clients-category" aria-label="Business category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="find-clients-minscore">Min Opportunity Score</Label>
              <Input id="find-clients-minscore" type="number" aria-label="Min Opportunity Score" value={minScore} onChange={(e) => setMinScore(e.target.value)} min="0" max="100" />
            </div>

            <div className="space-y-3 rounded-lg border p-3" role="group" aria-labelledby="find-clients-data-filters">
              <div className="flex items-center justify-between">
                <Label id="find-clients-data-filters" className="text-sm font-medium">Data Filters</Label>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={clearFilters}>
                  <X className="mr-1 h-3 w-3" />
                  Clear
                </Button>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={hasWebsite}
                  onChange={(e) => setHasWebsite(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                Has Website
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={hasEmail}
                  onChange={(e) => setHasEmail(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                Has Email
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={hasPhone}
                  onChange={(e) => setHasPhone(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                Has Phone
              </label>
              <div className="space-y-1">
                <Label htmlFor="find-clients-minrating">Min Rating (1-5)</Label>
                <Input
                  id="find-clients-minrating"
                  type="number"
                  aria-label="Min Rating (1-5)"
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  min="1"
                  max="5"
                  placeholder="1"
                  className="h-8"
                />
              </div>
            </div>

            <Button className="w-full" onClick={() => void handleSearch()} disabled={loading}>
              <Search className="mr-2 h-4 w-4" />
              {loading ? "Searching..." : "Search Businesses"}
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-1 flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Businesses</h2>
            <p className="text-sm text-gray-500">{total} results found</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setScrapeOpen(true)}>
              <Radar className="mr-1 h-4 w-4" />
              Scrape Google Maps
            </Button>
            <a href="/api/export?type=leads">
              <Button variant="outline" size="sm">
                <Download className="mr-1 h-4 w-4" />
                Export
              </Button>
            </a>
            <Button variant={viewMode === "list" ? "default" : "outline"} size="sm" aria-label="List view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
              <List className="h-4 w-4" />
            </Button>
            <Button variant={viewMode === "map" ? "default" : "outline"} size="sm" aria-label="Map view" aria-pressed={viewMode === "map"} onClick={() => setViewMode("map")}>
              <Map className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <BusinessList
          loading={loading}
          loadError={loadError}
          businesses={businesses}
          onOpen={(id) => router.push(`/find-clients/${id}`)}
          onSave={handleSaveLead}
        />
      </div>

      <div className="w-96 flex-shrink-0">
        <Card className="h-full overflow-hidden">
          <CardContent className="h-full p-0">
            <BusinessMap
              businesses={businesses}
              onMarkerClick={handleMarkerClick}
            />
          </CardContent>
        </Card>
      </div>

      <ScrapeDialog
        open={scrapeOpen}
        onOpenChange={setScrapeOpen}
        initialKeyword={scrapeInitialKeyword}
        initialLocation={searchQuery}
        onImported={handleSearch}
      />
    </div>
  )
}
