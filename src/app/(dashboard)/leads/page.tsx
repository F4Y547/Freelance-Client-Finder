"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/toast"
import { useLatestRequest } from "@/hooks/useLatestRequest"
import {
  Search,
  Filter,
  Users,
  MapPin,
  Mail,
  Phone,
  Globe,
  Eye,
  Send,
  Archive,
  ArchiveRestore,
  Trash2,
  X,
  AlertTriangle,
} from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-800",
  QUALIFIED: "bg-blue-100 text-blue-800",
  CONTACTED: "bg-yellow-100 text-yellow-800",
  REPLIED: "bg-cyan-100 text-cyan-800",
  INTERESTED: "bg-green-100 text-green-800",
  MEETING: "bg-purple-100 text-purple-800",
  PROPOSAL: "bg-indigo-100 text-indigo-800",
  WON: "bg-emerald-100 text-emerald-800",
  LOST: "bg-red-100 text-red-800",
  DO_NOT_CONTACT: "bg-gray-100 text-gray-500",
}

interface Lead {
  id: string
  status: string
  archived: boolean
  createdAt: string
  business: {
    name: string
    category: { name: string } | null
    city: string | null
    phone: string | null
    website: string | null
    email: string | null
  }
  opportunity: {
    score: number
    recommendedService: string | null
  } | null
}

export default function LeadsPage() {
  const router = useRouter()
  const { addToast } = useToast()
  const track = useLatestRequest()
  const [leads, setLeads] = useState<Lead[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [showArchived, setShowArchived] = useState(false)
  const [selectedLeads, setSelectedLeads] = useState<string[]>([])
  const [bulkStatusValue, setBulkStatusValue] = useState("")

  async function bulkAction(action: "archive" | "unarchive" | "delete" | "status", status?: string) {
    const ids = selectedLeads
    if (ids.length === 0) return
    try {
      const body: Record<string, unknown> = { leadIds: ids, action }
      if (action === "status" && status) body.status = status
      const res = await fetch("/api/leads/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        setSelectedLeads([])
        setBulkStatusValue("")
        const params = new URLSearchParams()
        if (statusFilter !== "all") params.set("status", statusFilter)
        params.set("archived", showArchived ? "1" : "0")
        // Keep the active search: without this the list silently reverts to
        // unfiltered results after every bulk action.
        if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim())
        params.set("pageSize", "100")
        const refresh = await fetch(`/api/leads?${params}`)
        if (refresh.ok) {
          const data = await refresh.json()
          setLeads(data.leads || [])
          setTotal(data.total || 0)
        }
        addToast({ title: `${ids.length} lead${ids.length === 1 ? "" : "s"} updated`, variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update leads", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update leads", variant: "error" })
    }
  }

  const handleGenerateOutreach = async (leadId: string) => {
    try {
      const res = await fetch("/api/outreach/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, tone: "professional" }),
      })
      if (res.ok) {
        addToast({ title: "Outreach generated", variant: "success" })
        router.push("/outreach")
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to generate outreach", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to generate outreach", variant: "error" })
    }
  }

  useEffect(() => {
    async function fetchLeads() {
      setLoading(true)
      const request = track()
      try {
        const params = new URLSearchParams()
        if (statusFilter !== "all") params.set("status", statusFilter)
        params.set("archived", showArchived ? "1" : "0")
        if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim())
        const res = await fetch(`/api/leads?pageSize=100&${params}`)
        if (!request.isLatest()) return
        if (!res.ok) {
          setLoadError(res.status === 401 ? "Your session has expired. Please sign in again." : "Couldn't load your leads.")
          return
        }
        const data = await res.json()
        if (!request.isLatest()) return
        setLoadError(null)
        setLeads(data.leads || [])
        setTotal(data.total || 0)
      } catch {
        if (!request.isLatest()) return
        setLoadError("Couldn't load your leads. Check your connection and try again.")
      } finally {
        if (request.isLatest()) setLoading(false)
      }
    }
    fetchLeads()
  }, [statusFilter, showArchived, debouncedSearch, track])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  async function toggleArchive(leadId: string, currentArchived: boolean) {
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: !currentArchived }),
      })
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, archived: !currentArchived } : l))
        )
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update lead", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update lead", variant: "error" })
    }
  }

  const filteredLeads = leads

  const visibleLeads = filteredLeads
  const allVisibleSelected = visibleLeads.length > 0 && visibleLeads.every((l) => selectedLeads.includes(l.id))

  function toggleSelectLead(id: string) {
    setSelectedLeads((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedLeads((prev) => prev.filter((id) => !visibleLeads.some((l) => l.id === id)))
    } else {
      setSelectedLeads((prev) => [...new Set([...prev, ...visibleLeads.map((l) => l.id)])])
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Leads</h1>
          <p className="text-gray-500">Manage your potential clients</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {!loading && visibleLeads.length > 0 && (
          <div className="flex items-center gap-2">
            <Checkbox checked={allVisibleSelected} onCheckedChange={toggleSelectAll} />
            <span className="text-sm text-gray-500">Select All</span>
          </div>
        )}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input placeholder="Search leads..." className="pl-10" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="QUALIFIED">Qualified</SelectItem>
            <SelectItem value="CONTACTED">Contacted</SelectItem>
            <SelectItem value="REPLIED">Replied</SelectItem>
            <SelectItem value="INTERESTED">Interested</SelectItem>
            <SelectItem value="MEETING">Meeting</SelectItem>
            <SelectItem value="PROPOSAL">Proposal</SelectItem>
            <SelectItem value="DO_NOT_CONTACT">Do Not Contact</SelectItem>
            <SelectItem value="WON">Won</SelectItem>
            <SelectItem value="LOST">Lost</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant={showArchived ? "default" : "outline"}
          size="sm"
          onClick={() => setShowArchived(!showArchived)}
        >
          <Archive className="mr-1 h-4 w-4" />
          {showArchived ? "Hide Archived" : "Show Archived"}
        </Button>
      </div>

      {selectedLeads.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg border bg-blue-50 p-3">
          <span className="text-sm font-medium text-blue-700">{selectedLeads.length} selected</span>
          <div className="h-5 w-px bg-blue-200" />
          <Button size="sm" variant="outline" onClick={() => bulkAction("archive")}>
            <Archive className="mr-1 h-3 w-3" /> Archive Selected
          </Button>
          <Button size="sm" variant="outline" onClick={() => bulkAction("unarchive")}>
            <ArchiveRestore className="mr-1 h-3 w-3" /> Unarchive Selected
          </Button>
          <Button size="sm" variant="outline" onClick={() => bulkAction("delete")} className="text-red-600 hover:text-red-700">
            <Trash2 className="mr-1 h-3 w-3" /> Delete Selected
          </Button>
          <Select value={bulkStatusValue} onValueChange={(v) => { setBulkStatusValue(v); bulkAction("status", v) }}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Change Status To..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DRAFT">Draft</SelectItem>
              <SelectItem value="QUALIFIED">Qualified</SelectItem>
              <SelectItem value="CONTACTED">Contacted</SelectItem>
              <SelectItem value="REPLIED">Replied</SelectItem>
              <SelectItem value="INTERESTED">Interested</SelectItem>
              <SelectItem value="MEETING">Meeting</SelectItem>
              <SelectItem value="PROPOSAL">Proposal</SelectItem>
              <SelectItem value="WON">Won</SelectItem>
              <SelectItem value="LOST">Lost</SelectItem>
              <SelectItem value="DO_NOT_CONTACT">Do Not Contact</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Clear selection"
            onClick={() => setSelectedLeads([])}
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4 space-y-3">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-48" />
              </CardContent>
            </Card>
          ))
        ) : filteredLeads.map((lead) => (
          <Card key={lead.id} className="cursor-pointer transition-all hover:shadow-md" onClick={() => router.push(`/leads/${lead.id}`)}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={selectedLeads.includes(lead.id)}
                      onCheckedChange={() => toggleSelectLead(lead.id)}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <h3 className="font-semibold text-gray-900">{lead.business.name}</h3>
                    <Badge className={STATUS_COLORS[lead.status]}>{lead.status}</Badge>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-sm text-gray-500">
                    {lead.business.city && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {lead.business.city}
                      </span>
                    )}
                    {lead.business.category && <span>{lead.business.category.name}</span>}
                  </div>
                  {lead.opportunity?.recommendedService && (
                    <p className="mt-2 text-sm text-blue-600">{lead.opportunity.recommendedService}</p>
                  )}
                  <div className="mt-2 flex items-center gap-1">
                    {lead.business.website && <Globe className="h-3 w-3 text-gray-400" />}
                    {lead.business.email && <Mail className="h-3 w-3 text-gray-400" />}
                    {lead.business.phone && <Phone className="h-3 w-3 text-gray-400" />}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {lead.opportunity && (
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-lg font-bold ${
                        lead.opportunity.score >= 90 ? "bg-red-100 text-red-700" :
                        lead.opportunity.score >= 80 ? "bg-orange-100 text-orange-700" :
                        "bg-yellow-100 text-yellow-700"
                      }`}
                    >
                      {lead.opportunity.score}
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-3 flex gap-2 border-t pt-3">
                <Button variant="outline" size="sm" className="flex-1" onClick={(e) => { e.stopPropagation(); router.push(`/leads/${lead.id}`) }}>
                  <Eye className="mr-1 h-3 w-3" />
                  View
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={(e) => { e.stopPropagation(); void handleGenerateOutreach(lead.id) }}
                >
                  <Send className="mr-1 h-3 w-3" />
                  Outreach
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => { e.stopPropagation(); toggleArchive(lead.id, lead.archived) }}
                >
                  {lead.archived ? <ArchiveRestore className="mr-1 h-3 w-3" /> : <Archive className="mr-1 h-3 w-3" />}
                  {lead.archived ? "Unarchive" : "Archive"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {!loading && total > leads.length && (
        <p className="text-center text-xs text-gray-500">
          Showing the {leads.length} most recent of {total} leads — use the status filter to narrow
          the list.
        </p>
      )}

      {!loading && loadError && (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700">{loadError}</p>
          </CardContent>
        </Card>
      )}

      {!loading && !loadError && filteredLeads.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Users className="h-12 w-12 text-gray-300" />
            <p className="mt-2 text-lg font-medium text-gray-500">{showArchived ? "No archived leads" : "No leads found"}</p>
            <p className="text-sm text-gray-400">Save leads from the Find Clients page</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
