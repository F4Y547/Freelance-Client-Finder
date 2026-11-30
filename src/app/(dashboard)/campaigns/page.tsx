"use client"
import { useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/toast"
import { useLatestRequest } from "@/hooks/useLatestRequest"
import { formatDateOnly } from "@/lib/format"
import {
  Target,
  Plus,
  MapPin,
  Play,
  Pause,
  Archive,
  Calendar,
  Trash2,
  BarChart3,
  Search,
  Pencil,
  AlertTriangle,
} from "lucide-react"

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-800",
  ACTIVE: "bg-green-100 text-green-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  COMPLETED: "bg-blue-100 text-blue-800",
  ARCHIVED: "bg-gray-100 text-gray-500",
}

interface Campaign {
  id: string
  name: string
  description: string | null
  status: string
  location: string | null
  radius: number
  categories: string[]
  opportunityThreshold: number
  startDate: string | null
  endDate: string | null
  recurringInterval?: string
  createdAt: string
  _count: { leads: number }
  leadsByStatus: Record<string, number>
}

export default function CampaignsPage() {
  const { addToast } = useToast()
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const track = useLatestRequest()
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null)
  const [form, setForm] = useState({ name: "", description: "", location: "", radius: 10, categories: "", opportunityThreshold: 65, startDate: "", endDate: "", recurringInterval: "NONE" })
  const [analyticsCampaignId, setAnalyticsCampaignId] = useState<string | null>(null)
const [analyticsData, setAnalyticsData] = useState<Record<string, number> | null>(null)
const [analyticsLoading, setAnalyticsLoading] = useState(false)
const [analyticsError, setAnalyticsError] = useState<string | null>(null)

  async function fetchCampaigns() {
    const request = track()
    try {
      const res = await fetch("/api/campaigns")
      if (!request.isLatest()) return
      if (!res.ok) {
        setLoadError(
          res.status === 401
            ? "Your session has expired. Please sign in again."
            : "Couldn't load your campaigns."
        )
        return
      }
      const data = await res.json()
      if (!request.isLatest()) return
      setLoadError(null)
      setCampaigns(data.campaigns || [])
    } catch {
      if (!request.isLatest()) return
      setLoadError("Couldn't load your campaigns. Check your connection and try again.")
    } finally {
      if (request.isLatest()) setLoading(false)
    }
  }

  async function handleUpdateStatus(id: string, status: string) {
    try {
      const res = await fetch(`/api/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      })
      if (res.ok) {
        addToast({ title: `Campaign ${status.toLowerCase()}`, variant: "success" })
        fetchCampaigns()
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Failed to update", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update campaign", variant: "error" })
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete campaign "${name}"? This cannot be undone.`)) return
    try {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" })
      if (res.ok) {
        addToast({ title: "Campaign deleted", variant: "success" })
        fetchCampaigns()
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Failed to delete", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to delete campaign", variant: "error" })
    }
  }

  async function handleDiscover(id: string) {
    try {
      addToast({ title: "Discovering businesses...", variant: "default" })
      const res = await fetch(`/api/campaigns/${id}/discover`, { method: "POST" })
      if (res.ok) {
        const data = await res.json()
        addToast({ title: `Found ${data.created} new leads from ${data.total} businesses`, variant: "success" })
        fetchCampaigns()
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Discovery failed", variant: "error" })
      }
    } catch {
      addToast({ title: "Discovery failed", variant: "error" })
    }
  }

  useEffect(() => {
    let cancelled = false
    fetch("/api/campaigns")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return
        setCampaigns(data.campaigns || [])
      })
      .catch((e) => {
        if (!cancelled) console.error(e)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!analyticsCampaignId) return
    let cancelled = false
    fetch(`/api/campaigns/${analyticsCampaignId}/analytics`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => {
        if (cancelled) return
        setAnalyticsData(d)
        setAnalyticsError(null)
      })
      .catch(() => {
        // Never present a failed load as an analytics panel full of zeroes.
        if (!cancelled) setAnalyticsError("Couldn't load campaign analytics.")
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [analyticsCampaignId])

  async function handleCreate() {
    try {
      const isEditing = !!editingCampaign
      const url = isEditing ? `/api/campaigns/${editingCampaign.id}` : "/api/campaigns"
      const method = isEditing ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          location: form.location,
          radius: form.radius,
          categories: form.categories ? form.categories.split(",").map((s) => s.trim()) : [],
          opportunityThreshold: form.opportunityThreshold,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
          recurringInterval: form.recurringInterval,
        }),
      })
      if (res.ok) {
        addToast({ title: isEditing ? "Campaign updated" : "Campaign created", variant: "success" })
        setShowCreateDialog(false)
        setEditingCampaign(null)
        setForm({ name: "", description: "", location: "", radius: 10, categories: "", opportunityThreshold: 65, startDate: "", endDate: "", recurringInterval: "NONE" })
        fetchCampaigns()
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Failed to save", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to save campaign", variant: "error" })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Campaigns</h1>
          <p className="text-gray-500">Manage your lead generation campaigns</p>
        </div>
        <Dialog open={showCreateDialog} onOpenChange={(open) => { setShowCreateDialog(open); if (!open) { setEditingCampaign(null); setForm({ name: "", description: "", location: "", radius: 10, categories: "", opportunityThreshold: 65, startDate: "", endDate: "", recurringInterval: "NONE" }) } }}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              New Campaign
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingCampaign ? "Edit Campaign" : "Create Campaign"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="campaign-name">Campaign Name</Label>
                <Input id="campaign-name" placeholder="e.g., Dhaka Restaurant Websites" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="campaign-description">Description</Label>
                <Textarea id="campaign-description" placeholder="Describe this campaign..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="campaign-location">Location</Label>
                  <Input id="campaign-location" placeholder="City or area" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="campaign-radius">Radius (km)</Label>
                  <Input id="campaign-radius" type="number" value={form.radius} onChange={(e) => setForm({ ...form, radius: parseInt(e.target.value) || 10 })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="campaign-categories">Business Categories (comma separated)</Label>
                <Input id="campaign-categories" placeholder="Restaurant, Hotel, Fitness" value={form.categories} onChange={(e) => setForm({ ...form, categories: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="campaign-threshold">Min Opportunity Score</Label>
                <Input id="campaign-threshold" type="number" aria-label="Min Opportunity Score" value={form.opportunityThreshold} onChange={(e) => setForm({ ...form, opportunityThreshold: parseInt(e.target.value) || 65 })} min={0} max={100} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="campaign-start">Start Date</Label>
                  <Input id="campaign-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="campaign-end">End Date</Label>
                  <Input id="campaign-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="campaign-recurring">Recurring discovery</Label>
                <select
                  id="campaign-recurring"
                  value={form.recurringInterval}
                  onChange={(e) => setForm({ ...form, recurringInterval: e.target.value })}
                  className="flex h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <option value="NONE">One-time</option>
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
                <p className="text-xs text-gray-500">
                  Recurring runs execute in the background worker while the campaign is active.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setShowCreateDialog(false); setEditingCampaign(null); setForm({ name: "", description: "", location: "", radius: 10, categories: "", opportunityThreshold: 65, startDate: "", endDate: "", recurringInterval: "NONE" }) }}>Cancel</Button>
                <Button onClick={handleCreate}>{editingCampaign ? "Update Campaign" : "Create Campaign"}</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-5 space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-48" />
              </CardContent>
            </Card>
          ))
        ) : campaigns.map((campaign) => {
          // Counts come from the server groupBy, not an embedded (possibly capped) lead list.
          const byStatus = campaign.leadsByStatus
          const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0)
          const contacted = total - (byStatus.DRAFT ?? 0)
          const replied =
            (byStatus.REPLIED ?? 0) +
            (byStatus.INTERESTED ?? 0) +
            (byStatus.MEETING ?? 0) +
            (byStatus.WON ?? 0)
          return (
            <Card key={campaign.id} className="cursor-pointer transition-all hover:shadow-md">
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-gray-900">{campaign.name}</h3>
                      <Badge className={STATUS_COLORS[campaign.status]}>{campaign.status}</Badge>
                    </div>
                  {campaign.description && <p className="mt-1 text-sm text-gray-500 line-clamp-1">{campaign.description}</p>}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-4 text-sm text-gray-500">
                  {campaign.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {campaign.location} · {campaign.radius}km
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Target className="h-3 w-3" />
                    {campaign.opportunityThreshold}+ score
                  </span>
                </div>

                {(campaign.startDate || campaign.endDate) && (
                  <div className="mt-2 flex items-center gap-4 text-sm text-gray-500">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {campaign.startDate && campaign.endDate
                        ? `${formatDateOnly(campaign.startDate)} – ${formatDateOnly(campaign.endDate)}`
                        : campaign.startDate
                          ? `From ${formatDateOnly(campaign.startDate)}`
                          : campaign.endDate
                            ? `Until ${formatDateOnly(campaign.endDate)}`
                            : ""}
                    </span>
                  </div>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-gray-50 p-2">
                    <p className="text-lg font-bold text-gray-900">{campaign._count.leads}</p>
                    <p className="text-xs text-gray-500">Leads</p>
                  </div>
                  <div className="rounded-lg bg-gray-50 p-2">
                    <p className="text-lg font-bold text-gray-900">{contacted}</p>
                    <p className="text-xs text-gray-500">Contacted</p>
                  </div>
                  <div className="rounded-lg bg-gray-50 p-2">
                    <p className="text-lg font-bold text-gray-900">{replied}</p>
                    <p className="text-xs text-gray-500">Replies</p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-4">
                  <span className="flex items-center gap-1 text-xs text-gray-400">
                    <Calendar className="h-3 w-3" />
                    {new Date(campaign.createdAt).toLocaleDateString()}
                  </span>
                  <div className="flex gap-1">
                    {campaign.status === "ACTIVE" && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Discover" aria-label={`Discover businesses for ${campaign.name}`} onClick={() => handleDiscover(campaign.id)}>
                        <Search className="h-4 w-4" />
                      </Button>
                    )}
                    {(campaign.status === "ACTIVE" || campaign.status === "PAUSED") && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Analytics" aria-label={`View analytics for ${campaign.name}`} onClick={() => { setAnalyticsCampaignId(campaign.id); setAnalyticsData(null); setAnalyticsLoading(true) }}>
                        <BarChart3 className="h-4 w-4" />
                      </Button>
                    )}
                    {campaign.status === "DRAFT" && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" aria-label={`Edit ${campaign.name}`} onClick={() => {
                        setEditingCampaign(campaign)
                        setForm({
                          name: campaign.name,
                          description: campaign.description || "",
                          location: campaign.location || "",
                          radius: campaign.radius,
                          categories: campaign.categories.join(", "),
                          opportunityThreshold: campaign.opportunityThreshold,
                          startDate: campaign.startDate || "",
                          endDate: campaign.endDate || "",
                          recurringInterval: campaign.recurringInterval || "NONE",
                        })
                        setShowCreateDialog(true)
                      }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {campaign.status === "ACTIVE" && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Pause" aria-label={`Pause ${campaign.name}`} onClick={() => handleUpdateStatus(campaign.id, "PAUSED")}>
                        <Pause className="h-4 w-4" />
                      </Button>
                    )}
                    {(campaign.status === "DRAFT" || campaign.status === "PAUSED") && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Start" aria-label={`Start ${campaign.name}`} onClick={() => handleUpdateStatus(campaign.id, "ACTIVE")}>
                        <Play className="h-4 w-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-8 w-8" title="Archive" aria-label={`Archive ${campaign.name}`} onClick={() => handleUpdateStatus(campaign.id, "ARCHIVED")}>
                      <Archive className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700" title="Delete" aria-label={`Delete ${campaign.name}`} onClick={() => handleDelete(campaign.id, campaign.name)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {!loading && loadError && (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
              {loadError}
            </p>
          </CardContent>
        </Card>
      )}

      {!loading && !loadError && campaigns.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Target className="h-12 w-12 text-gray-300" />
            <p className="mt-2 text-lg font-medium text-gray-500">No campaigns yet</p>
            <p className="text-sm text-gray-400">Create a campaign to start generating leads</p>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!analyticsCampaignId} onOpenChange={(open) => { if (!open) { setAnalyticsCampaignId(null); setAnalyticsData(null) } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Campaign Analytics</DialogTitle>
          </DialogHeader>
          {analyticsLoading ? (
            <div className="grid grid-cols-2 gap-4 py-4">
              {[1,2,3,4,5,6].map((i) => <Skeleton key={i} className="h-20 rounded-lg" />)}
            </div>
          ) : analyticsData ? (
            <div className="grid grid-cols-2 gap-4 py-4">
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-gray-900">{analyticsData.totalLeads}</p>
                <p className="text-xs text-gray-500">Total Leads</p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-blue-600">{analyticsData.contactedLeads}</p>
                <p className="text-xs text-gray-500">Contacted</p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-green-600">{analyticsData.wonLeads}</p>
                <p className="text-xs text-gray-500">Won</p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-purple-600">{analyticsData.conversionRate}%</p>
                <p className="text-xs text-gray-500">Conversion Rate</p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-orange-600">{analyticsData.responseRate}%</p>
                <p className="text-xs text-gray-500">Response Rate</p>
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-center">
                <p className="text-2xl font-bold text-emerald-600">${analyticsData.revenue?.toLocaleString()}</p>
                <p className="text-xs text-gray-500">Revenue</p>
              </div>
            </div>
          ) : analyticsError ? (
            <p className="py-6 text-center text-sm text-red-600" role="alert">
              {analyticsError} Close and reopen to try again.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
