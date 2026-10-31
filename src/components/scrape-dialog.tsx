"use client"
import { useEffect, useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/components/ui/toast"
import { isFailureStatus, isSuccessStatus } from "@/lib/scraper/types"
import { AlertTriangle, Loader2, Plus, Trash2 } from "lucide-react"

type Phase = "idle" | "creating" | "polling" | "ingesting" | "done" | "error"

interface IngestSummary {
  created: number
  updated: number
  skipped: number
  total: number
}

const POLL_INTERVAL_MS = 5000
const MAX_POLLS = 180 // ~15 minutes

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function ScrapeDialog({
  open,
  onOpenChange,
  initialKeyword,
  initialLocation,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialKeyword: string
  initialLocation: string
  onImported: () => void
}) {
  const { addToast } = useToast()
  const [keywords, setKeywords] = useState<string[]>([initialKeyword])
  const [location, setLocation] = useState(initialLocation)
  const [depth, setDepth] = useState("5")
  const [extractEmails, setExtractEmails] = useState(true)
  const [phase, setPhase] = useState<Phase>("idle")
  const [status, setStatus] = useState<string>("")
  const [error, setError] = useState<string>("")
  const [summary, setSummary] = useState<IngestSummary | null>(null)
  const cancelledRef = useRef(false)
  const running = phase === "creating" || phase === "polling" || phase === "ingesting"

  useEffect(() => {
    return () => {
      cancelledRef.current = true
    }
  }, [])

  const handleOpenChange = (v: boolean) => {
    if (v) {
      setKeywords([initialKeyword])
      setLocation(initialLocation)
      setDepth("5")
      setExtractEmails(true)
      setPhase("idle")
      setStatus("")
      setError("")
      setSummary(null)
      cancelledRef.current = false
    }
    if (!running || !v) onOpenChange(v)
  }

  const updateKeyword = (index: number, value: string) => {
    setKeywords((prev) => prev.map((k, i) => (i === index ? value : k)))
  }

  const addKeyword = () => setKeywords((prev) => [...prev, ""])
  const removeKeyword = (index: number) =>
    setKeywords((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))

  const fail = (message: string) => {
    setError(message)
    setPhase("error")
  }

  const handleStart = async () => {
    const cleaned = keywords.map((k) => k.trim()).filter(Boolean)
    if (cleaned.length === 0) {
      addToast({ title: "Enter at least one keyword", variant: "error" })
      return
    }
    if (!location.trim()) {
      addToast({ title: "Enter a location", variant: "error" })
      return
    }

    cancelledRef.current = false
    setError("")
    setSummary(null)
    setStatus("")
    setPhase("creating")

    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywords: cleaned,
          location: location.trim(),
          depth: parseInt(depth, 10),
          email: extractEmails,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        fail(data.error || "Failed to start scrape")
        return
      }
      if (data.warning) {
        addToast({ title: data.warning, variant: "default" })
      }

      const jobId = data.jobId as string
      setPhase("polling")

      let finalStatus = "unknown"
      for (let i = 0; i < MAX_POLLS; i++) {
        await sleep(POLL_INTERVAL_MS)
        if (cancelledRef.current) return
        const statusRes = await fetch(`/api/scrape/${jobId}`)
        if (!statusRes.ok) {
          const errData = await statusRes.json().catch(() => ({}))
          fail(errData.error || "Lost contact with scraper")
          return
        }
        const statusData = await statusRes.json()
        setStatus(statusData.status)
        if (isSuccessStatus(statusData.status)) {
          finalStatus = "ok"
          break
        }
        if (isFailureStatus(statusData.status)) {
          fail(
            statusData.status.toLowerCase() === "cancelled"
              ? "Scrape job was cancelled."
              : "Scrape job failed. You may be temporarily rate-limited by Google — wait a while, lower depth, or add proxies (SCRAPER_PROXIES)."
          )
          return
        }
      }

      if (finalStatus !== "ok") {
        fail("Scrape timed out (15 minutes). Try a lower depth or fewer keywords.")
        return
      }

      setPhase("ingesting")
      const ingestRes = await fetch(`/api/scrape/${jobId}/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cleanup: true }),
      })
      const ingestData = await ingestRes.json()
      if (!ingestRes.ok) {
        fail(ingestData.error || "Failed to import results")
        return
      }

      setSummary(ingestData as IngestSummary)
      setPhase("done")
      onImported()
      addToast({
        title: `Imported ${ingestData.created} new, ${ingestData.updated} updated businesses`,
        variant: "success",
      })
    } catch {
      fail("Unexpected error while scraping")
    }
  }

  const handleCancel = () => {
    cancelledRef.current = true
    setPhase("idle")
    setStatus("")
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Scrape Google Maps</DialogTitle>
          <DialogDescription>
            Runs a local scraper job (Docker) against Google Maps and imports the results
            into your business database.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <div className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                One job at a time. High depth or repeated runs without proxies can get your IP
                temporarily rate-limited by Google. Scraped phones/emails are personal data —
                follow GDPR/CCPA/CAN-SPAM when contacting leads.
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label id="scrape-keywords-label">Keywords</Label>
            <div className="space-y-2" aria-labelledby="scrape-keywords-label">
            {keywords.map((kw, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  id={`scrape-keyword-${i}`}
                  placeholder='e.g. "dentists in Denver CO"'
                  value={kw}
                  disabled={running}
                  onChange={(e) => updateKeyword(i, e.target.value)}
                />
                {keywords.length > 1 && (
                  <Button
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    disabled={running}
                    onClick={() => removeKeyword(i)}
                    aria-label={`Remove keyword ${kw.trim() || i + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              disabled={running || keywords.length >= 20}
              onClick={addKeyword}
            >
              <Plus className="mr-1 h-3 w-3" />
              Add keyword
            </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="scrape-location">Location</Label>
            <Input
              id="scrape-location"
              placeholder='City, ST or "lat, lon"'
              value={location}
              disabled={running}
              onChange={(e) => setLocation(e.target.value)}
            />
            <p className="text-xs text-gray-400">
              Resolved via Nominatim if not coordinates. Bake the city into each keyword too.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="scrape-depth">Depth (results per keyword)</Label>
              <Select value={depth} onValueChange={setDepth} disabled={running}>
                <SelectTrigger id="scrape-depth" aria-label="Results per keyword"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[1, 3, 5, 8, 10, 15, 20].map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d}{d === 5 ? " (safe default)" : d >= 15 ? " (risky)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={extractEmails}
                  onCheckedChange={setExtractEmails}
                  disabled={running}
                />
                Extract emails (slower)
              </label>
            </div>
          </div>

          {phase !== "idle" && (
            <div
              className={`rounded-md border p-3 text-sm ${
                phase === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : phase === "done"
                    ? "border-green-200 bg-green-50 text-green-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              <div className="flex items-center gap-2">
                {running && <Loader2 className="h-4 w-4 animate-spin" />}
                {phase === "creating" && "Starting scrape job…"}
                {phase === "polling" && (
                  <span>Scraping… status: {status || "starting"}</span>
                )}
                {phase === "ingesting" && "Importing results into database…"}
                {phase === "done" && summary && (
                  <span>
                    Done — {summary.total} rows: {summary.created} new, {summary.updated}{" "}
                    updated, {summary.skipped} skipped.
                  </span>
                )}
                {phase === "error" && error}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          {running ? (
            <Button variant="outline" onClick={handleCancel}>
              Stop watching
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={handleStart}>
                {phase === "done" ? "Scrape again" : "Start scrape"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
