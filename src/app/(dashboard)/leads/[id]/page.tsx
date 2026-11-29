"use client"
import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"
import { formatDateOnly, formatDateTime } from "@/lib/format"
import {
  ArrowLeft,
  MapPin,
  Globe,
  Phone,
  Mail,
  Send,
  Calendar,
  CheckCircle,
  Lightbulb,
  Clock,
  ExternalLink,
  TrendingUp,
  StickyNote,
  ListTodo,
  CheckSquare,
  Plus,
  X,
  Bell,
  History,
} from "lucide-react"

interface LeadDetail {
  id: string
  status: string
  revenue: number | null
  notes: string | null
  tags: string[]
  consentStatus: string
  consentSource: string | null
  consentAt: string | null
  createdAt: string
  business: {
    id: string
    name: string
    category: { name: string } | null
    address: string | null
    city: string | null
    phone: string | null
    website: string | null
    email: string | null
    rating: number | null
    reviewCount: number | null
  }
  opportunity: {
    score: number
    priority: string
    recommendedService: string | null
    evidence: string
    suggestedPitch: string | null
    scoreBreakdown: string | null
  } | null
  outreach: Array<{
    id: string
    subject: string
    status: string
    sentAt: string | null
  }>
}

interface Task {
  id: string
  title: string
  dueDate: string | null
  completed: boolean
}

interface FollowUp {
  id: string
  scheduledAt: string
  status: string
  completedAt: string | null
  leadId: string
}

const STATUS_OPTIONS = [
  { value: "DRAFT", label: "Draft" },
  { value: "QUALIFIED", label: "Qualified" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "REPLIED", label: "Replied" },
  { value: "INTERESTED", label: "Interested" },
  { value: "MEETING", label: "Meeting" },
  { value: "PROPOSAL", label: "Proposal" },
  { value: "WON", label: "Won" },
  { value: "LOST", label: "Lost" },
  { value: "DO_NOT_CONTACT", label: "Do Not Contact" },
]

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

function parseStringArray(value: string | null | undefined): string[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : []
  } catch {
    return []
  }
}

function parseNumberRecord(value: string | null | undefined): Record<string, number> {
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

export default function LeadDetailPage() {
  const params = useParams()
  const router = useRouter()
  const { addToast } = useToast()
  const [lead, setLead] = useState<LeadDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [notes, setNotes] = useState("")
  const [status, setStatus] = useState("")
  const [newTag, setNewTag] = useState("")
  const [tags, setTags] = useState<string[]>([])
  const [tagsLoading, setTagsLoading] = useState(true)
  const [followUpDate, setFollowUpDate] = useState("")
  const [newTaskTitle, setNewTaskTitle] = useState("")
  const [newTaskDueDate, setNewTaskDueDate] = useState("")
  const [tasks, setTasks] = useState<Task[]>([])
  const [scoreTips, setScoreTips] = useState<string[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [followUpsLoading, setFollowUpsLoading] = useState(true)
  const [newFollowUpDate, setNewFollowUpDate] = useState("")
  const [revenue, setRevenue] = useState("")
  const [savingRevenue, setSavingRevenue] = useState(false)
  const [history, setHistory] = useState<Array<{ id: string; fromStatus: string; toStatus: string; reason: string | null; createdAt: string }>>([])
  const [historyLoading, setHistoryLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function fetchLead() {
      setLead(null)
      setNotes("")
      setStatus("")
      setRevenue("")
      setLoading(true)
      try {
        const res = await fetch(`/api/leads/${params.id}`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          if (cancelled) return
          setLead(data.lead)
          setNotes(data.lead.notes || "")
          setStatus(data.lead.status)
          setRevenue(data.lead.revenue?.toString() || "")
        }
      } catch (e) {
        console.error(e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchLead()
    return () => {
      cancelled = true
    }
  }, [params.id])

  useEffect(() => {
    let cancelled = false
    async function fetchScoreAdvice() {
      setScoreTips([])
      try {
        const res = await fetch(`/api/leads/${params.id}/score`)
        if (cancelled || !res.ok) return
        const data = await res.json()
        if (cancelled) return
        setScoreTips(Array.isArray(data.tips) ? data.tips : [])
      } catch {
        if (!cancelled) setScoreTips([])
      }
    }
    fetchScoreAdvice()
    return () => {
      cancelled = true
    }
  }, [params.id])

  useEffect(() => {
    let cancelled = false
    async function fetchTags() {
      setTags([])
      setTagsLoading(true)
      try {
        const res = await fetch(`/api/leads/${params.id}/tags`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) setTags(data.tags || [])
        }
      } catch (e) {
        console.error(e)
      } finally {
        if (!cancelled) setTagsLoading(false)
      }
    }
    fetchTags()
    return () => {
      cancelled = true
    }
  }, [params.id])

  useEffect(() => {
    let cancelled = false
    async function fetchTasks() {
      setTasks([])
      setTasksLoading(true)
      try {
        const res = await fetch(`/api/tasks?leadId=${params.id}`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) setTasks(data.tasks || [])
        }
      } catch (e) {
        console.error(e)
      } finally {
        if (!cancelled) setTasksLoading(false)
      }
    }
    fetchTasks()
    return () => {
      cancelled = true
    }
  }, [params.id])

  useEffect(() => {
    let cancelled = false
    async function fetchFollowUps() {
      setFollowUps([])
      setFollowUpsLoading(true)
      try {
        const res = await fetch(`/api/follow-ups?leadId=${params.id}`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          const filtered = (data.followUps || []).filter(
            (fu: FollowUp) => fu.leadId === params.id
          )
          if (!cancelled) setFollowUps(filtered)
        }
      } catch (e) {
        console.error(e)
      } finally {
        if (!cancelled) setFollowUpsLoading(false)
      }
    }
    fetchFollowUps()
    return () => {
      cancelled = true
    }
  }, [params.id])

  useEffect(() => {
    let cancelled = false
    async function fetchHistory() {
      setHistory([])
      setHistoryLoading(true)
      try {
        const res = await fetch(`/api/leads/${params.id}/history`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) setHistory(data.history || [])
        }
      } catch (e) {
        console.error(e)
      } finally {
        if (!cancelled) setHistoryLoading(false)
      }
    }
    fetchHistory()
    return () => {
      cancelled = true
    }
  }, [params.id])

  const handleCreateTask = async () => {
    if (!newTaskTitle.trim()) return
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: params.id,
          title: newTaskTitle.trim(),
          dueDate: newTaskDueDate ? new Date(newTaskDueDate).toISOString() : null,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        setTasks([...tasks, data.task])
        setNewTaskTitle("")
        setNewTaskDueDate("")
        addToast({ title: "Task created", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to create task", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to create task", variant: "error" })
    }
  }

  const handleToggleTask = async (taskId: string, completed: boolean) => {
    try {
      const res = await fetch(`/api/tasks?id=${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: !completed }),
      })
      if (res.ok) {
        setTasks(tasks.map((t) => (t.id === taskId ? { ...t, completed: !completed } : t)))
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update task", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update task", variant: "error" })
    }
  }

  const handleDeleteTask = async (taskId: string) => {
    try {
      const res = await fetch(`/api/tasks?id=${taskId}`, {
        method: "DELETE",
      })
      if (res.ok) {
        setTasks(tasks.filter((t) => t.id !== taskId))
        addToast({ title: "Task deleted", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to delete task", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to delete task", variant: "error" })
    }
  }

  const handleCreateFollowUp = async () => {
    if (!newFollowUpDate.trim()) return
    try {
      const res = await fetch("/api/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: params.id,
          scheduledAt: new Date(newFollowUpDate).toISOString(),
        }),
      })
      if (res.ok) {
        const data = await res.json()
        setFollowUps([...followUps, data.followUp])
        setNewFollowUpDate("")
        addToast({ title: "Follow-up scheduled", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to schedule follow-up", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to schedule follow-up", variant: "error" })
    }
  }

  const handleCompleteFollowUp = async (followUpId: string) => {
    try {
      const res = await fetch(`/api/follow-ups?id=${followUpId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED", completedAt: new Date().toISOString() }),
      })
      if (res.ok) {
        setFollowUps(
          followUps.map((fu) =>
            fu.id === followUpId
              ? { ...fu, status: "COMPLETED", completedAt: new Date().toISOString() }
              : fu
          )
        )
        addToast({ title: "Follow-up completed", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update follow-up", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update follow-up", variant: "error" })
    }
  }

  const handleCancelFollowUp = async (followUpId: string) => {
    try {
      const res = await fetch(`/api/follow-ups?id=${followUpId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      })
      if (res.ok) {
        setFollowUps(
          followUps.map((fu) =>
            fu.id === followUpId ? { ...fu, status: "CANCELLED" } : fu
          )
        )
        addToast({ title: "Follow-up cancelled", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to cancel follow-up", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to cancel follow-up", variant: "error" })
    }
  }

  const handleUpdateStatus = async (newStatus: string) => {
    const previous = status
    setStatus(newStatus)
    try {
      const res = await fetch(`/api/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setStatus(previous)
        addToast({ title: data?.error || "Failed to update status", variant: "error" })
        return
      }
      addToast({ title: "Status updated", variant: "success" })
    } catch {
      setStatus(previous)
      addToast({ title: "Failed to update status", variant: "error" })
    }
  }

  const handleConsent = async (consentStatus: "OPTED_IN" | "OPTED_OUT") => {
    try {
      const res = await fetch(`/api/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consentStatus, consentSource: "confirmed-in-clientfinder" }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Failed to record consent", variant: "error" })
        return
      }
      // PATCH returns the bare row; reload with relations so the page keeps
      // rendering the business and opportunity details.
      const fresh = await fetch(`/api/leads/${params.id}`)
      if (fresh.ok) setLead((await fresh.json()).lead)
      addToast({
        title:
          consentStatus === "OPTED_IN"
            ? "Consent recorded — outreach unlocked"
            : "Marked opted out and added to suppression list",
        variant: "success",
      })
    } catch {
      addToast({ title: "Failed to record consent", variant: "error" })
    }
  }

  const handleSaveNotes = async () => {
    try {
      const res = await fetch(`/api/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to save notes", variant: "error" })
        return
      }
      addToast({ title: "Notes saved", variant: "success" })
    } catch {
      addToast({ title: "Failed to save notes", variant: "error" })
    }
  }

  const handleSaveRevenue = async () => {
    const amount = parseFloat(revenue)
    if (isNaN(amount)) return
    setSavingRevenue(true)
    try {
      const res = await fetch(`/api/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revenue: amount }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to save revenue", variant: "error" })
        return
      }
      addToast({ title: "Revenue saved", variant: "success" })
    } catch {
      addToast({ title: "Failed to save revenue", variant: "error" })
    } finally {
      setSavingRevenue(false)
    }
  }

  const handleAddTag = async () => {
    if (!newTag.trim()) return
    try {
      const res = await fetch(`/api/leads/${params.id}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: newTag.trim() }),
      })
      if (res.ok) {
        const data = await res.json()
        setTags(data.tags)
        setNewTag("")
        addToast({ title: "Tag added", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to add tag", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to add tag", variant: "error" })
    }
  }

  const handleRemoveTag = async (tag: string) => {
    try {
      const res = await fetch(`/api/leads/${params.id}/tags`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag }),
      })
      if (res.ok) {
        const data = await res.json()
        setTags(data.tags)
        addToast({ title: "Tag removed", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to remove tag", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to remove tag", variant: "error" })
    }
  }

  const handleScheduleFollowUp = async () => {
    if (!followUpDate) return
    try {
      const res = await fetch("/api/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead?.id, scheduledAt: new Date(followUpDate).toISOString() }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to schedule follow-up", variant: "error" })
        return
      }
      addToast({ title: "Follow-up scheduled", variant: "success" })
      setFollowUpDate("")
    } catch {
      addToast({ title: "Failed to schedule follow-up", variant: "error" })
    }
  }

  const handleGenerateOutreach = async () => {
    try {
      const res = await fetch("/api/outreach/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead?.id, tone: "professional" }),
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

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    )
  }

  if (!lead) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500">Lead not found</p>
        <Button variant="outline" onClick={() => router.back()} className="mt-4">Go Back</Button>
      </div>
    )
  }

  const scoreColor = lead.opportunity && lead.opportunity.score >= 90 ? "text-red-600 bg-red-50" :
    lead.opportunity && lead.opportunity.score >= 80 ? "text-orange-600 bg-orange-50" :
    lead.opportunity && lead.opportunity.score >= 65 ? "text-yellow-600 bg-yellow-50" :
    "text-blue-600 bg-blue-50"

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={() => router.back()}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{lead.business.name}</h1>
            {lead.business.category && <Badge variant="secondary">{lead.business.category.name}</Badge>}
            <Badge className={STATUS_COLORS[status]}>{status}</Badge>
          </div>
          {status === "WON" && (
            <div className="flex items-center gap-2 mt-2">
              <Label htmlFor="lead-revenue" className="text-sm font-medium text-gray-600">Revenue:</Label>
              <span className="text-sm text-gray-500">$</span>
              <Input
                id="lead-revenue"
                type="number"
                value={revenue}
                onChange={(e) => setRevenue(e.target.value)}
                placeholder="0.00"
                className="w-40 h-8 text-sm"
              />
              <Button size="sm" onClick={handleSaveRevenue} disabled={savingRevenue || !revenue}>
                {savingRevenue ? "Saving..." : "Save"}
              </Button>
            </div>
          )}
          <div className="flex items-center gap-4 text-sm text-gray-500 mt-1">
            {lead.business.city && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {lead.business.city}
              </span>
            )}
            {lead.opportunity && (
              <span className="font-medium text-gray-700">Score: {lead.opportunity.score}</span>
            )}
          </div>
        </div>
        <Button onClick={handleGenerateOutreach}>
          <Send className="mr-2 h-4 w-4" />
          Generate Outreach
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>CRM Pipeline</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((opt) => (
                  <Button
                    key={opt.value}
                    variant={status === opt.value ? "default" : "outline"}
                    size="sm"
                    onClick={() => handleUpdateStatus(opt.value)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {lead.opportunity && (
            <Card>
              <CardHeader>
                <CardTitle>Opportunity Analysis</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-6 mb-4">
                  <div className={`flex h-16 w-16 items-center justify-center rounded-xl text-xl font-bold ${scoreColor}`}>
                    {lead.opportunity.score}
                  </div>
                  <div>
                    {lead.opportunity.recommendedService && (
                      <p className="font-medium text-blue-600">{lead.opportunity.recommendedService}</p>
                    )}
                    {lead.opportunity.suggestedPitch && (
                      <p className="text-sm text-gray-600 italic mt-1">&ldquo;{lead.opportunity.suggestedPitch}&rdquo;</p>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  {parseStringArray(lead.opportunity.evidence).map((e, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm">
                      <CheckCircle className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />
                      <span>{e}</span>
                    </div>
                  ))}
                </div>
                {scoreTips.length > 0 && (
                  <div className="mt-4 border-t pt-4 space-y-2">
                    <p className="text-sm font-medium text-gray-700">What to consider</p>
                    {scoreTips.map((tip, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm text-gray-600">
                        <Lightbulb className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {lead.opportunity?.scoreBreakdown && (() => {
            const breakdown = parseNumberRecord(lead.opportunity.scoreBreakdown)
            const factors: { key: string; label: string; max: number; color: string }[] = [
              { key: "serviceRelevance", label: "Service Relevance", max: 30, color: "bg-blue-500" },
              { key: "businessNeedSignals", label: "Business Need", max: 20, color: "bg-indigo-500" },
              { key: "contactability", label: "Contactability", max: 15, color: "bg-green-500" },
              { key: "businessQuality", label: "Business Quality", max: 10, color: "bg-emerald-500" },
              { key: "locationFit", label: "Location Fit", max: 10, color: "bg-purple-500" },
              { key: "websiteSignals", label: "Website Signals", max: 10, color: "bg-orange-500" },
              { key: "dataFreshness", label: "Data Freshness", max: 5, color: "bg-teal-500" },
            ]
            return (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    Score Breakdown
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {factors.map((f) => {
                    const value = breakdown[f.key] ?? 0
                    const pct = Math.round((value / f.max) * 100)
                    return (
                      <div key={f.key} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-700">{f.label}</span>
                          <span className="text-gray-500">{value} / {f.max}</span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-100">
                          <div className={`h-2 rounded-full ${f.color} transition-all`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )
                  })}
                  <div className="pt-2 border-t">
                    <div className="flex items-center justify-between text-sm font-medium">
                      <span className="text-gray-900">Total Score</span>
                      <span className="text-gray-900">{breakdown.total ?? lead.opportunity.score} / 100</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })()}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4" />
                Status History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {historyLoading ? (
                <div className="flex items-center justify-center py-6">
                  <div className="h-6 w-6 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : history.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No status changes recorded</p>
              ) : (
                <div className="relative ml-3">
                  <div className="absolute left-0 top-0 bottom-0 w-px bg-gray-200" />
                  <div className="space-y-4">
                    {history.map((entry) => (
                      <div key={entry.id} className="relative flex gap-4">
                        <div className="absolute left-0 top-1.5 h-2.5 w-2.5 -translate-x-[4.5px] rounded-full border-2 border-white bg-blue-500" />
                        <div className="flex-1 pl-2">
                          <div className="flex items-center gap-2 text-sm">
                            <Badge className={STATUS_COLORS[entry.fromStatus]}>{entry.fromStatus}</Badge>
                            <span className="text-gray-400">&rarr;</span>
                            <Badge className={STATUS_COLORS[entry.toStatus]}>{entry.toStatus}</Badge>
                          </div>
                          {entry.reason && (
                            <p className="mt-1 text-sm text-gray-600">{entry.reason}</p>
                          )}
                          <p className="mt-0.5 text-xs text-gray-400">{new Date(entry.createdAt).toLocaleString()}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <StickyNote className="h-4 w-4" />
                Notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                placeholder="Add notes about this lead..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
              />
              <Button size="sm" onClick={handleSaveNotes}>Save Notes</Button>
            </CardContent>
          </Card>

          {lead.outreach.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Outreach History</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {lead.outreach.map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-lg border p-3">
                    <div>
                      <p className="font-medium text-sm">{o.subject}</p>
                      <p className="text-xs text-gray-500">{o.status}</p>
                    </div>
                    {o.sentAt && <span className="text-xs text-gray-400">{o.sentAt}</span>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ListTodo className="h-4 w-4" />
                Tasks
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Input
                  placeholder="Task title..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreateTask()}
                  className="flex-1 min-w-[200px]"
                />
                <Input
                  type="datetime-local"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  className="w-[200px]"
                />
                <Button size="sm" onClick={handleCreateTask} disabled={!newTaskTitle.trim()}>
                  <Plus className="mr-1 h-4 w-4" />
                  Add Task
                </Button>
              </div>

              {tasksLoading ? (
                <div className="flex items-center justify-center py-6">
                  <div className="h-6 w-6 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : tasks.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No tasks yet</p>
              ) : (
                <div className="space-y-2">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between rounded-lg border p-3"
                    >
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`Toggle ${task.title}`}
                          aria-pressed={task.completed}
                          onClick={() => handleToggleTask(task.id, task.completed)}
                          className="flex-shrink-0"
                        >
                          <CheckSquare
                            className={`h-5 w-5 ${
                              task.completed
                                ? "text-green-600 fill-green-100"
                                : "text-gray-400 hover:text-gray-600"
                            }`}
                          />
                        </button>
                        <div>
                          <p
                            className={`font-medium text-sm ${
                              task.completed ? "line-through text-gray-400" : "text-gray-900"
                            }`}
                          >
                            {task.title}
                          </p>
                          {task.dueDate && (
                            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                              <Calendar className="h-3 w-3" />
                              {formatDateOnly(task.dueDate)}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete task ${task.title}`}
                        onClick={() => handleDeleteTask(task.id)}
                        className="text-gray-400 hover:text-red-500 flex-shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-4 w-4" />
                Follow-Ups
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Input
                  type="datetime-local"
                  value={newFollowUpDate}
                  onChange={(e) => setNewFollowUpDate(e.target.value)}
                  className="w-[240px]"
                />
                <Button size="sm" onClick={handleCreateFollowUp} disabled={!newFollowUpDate.trim()}>
                  <Plus className="mr-1 h-4 w-4" />
                  Schedule Follow-Up
                </Button>
              </div>

              {followUpsLoading ? (
                <div className="flex items-center justify-center py-6">
                  <div className="h-6 w-6 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : followUps.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No follow-ups scheduled</p>
              ) : (
                <div className="space-y-2">
                  {followUps.map((fu) => (
                    <div
                      key={fu.id}
                      className="flex items-center justify-between rounded-lg border p-3"
                    >
                      <div className="flex items-center gap-3">
                        <Calendar className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-gray-900">
                            {formatDateTime(fu.scheduledAt)}
                          </p>
                          {fu.completedAt && (
                            <p className="text-xs text-gray-500">
                              Completed: {formatDateTime(fu.completedAt)}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          className={
                            fu.status === "PENDING"
                              ? "bg-yellow-100 text-yellow-800"
                              : fu.status === "COMPLETED"
                              ? "bg-green-100 text-green-800"
                              : "bg-gray-100 text-gray-600"
                          }
                        >
                          {fu.status}
                        </Badge>
                        {fu.status === "PENDING" && (
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label="Mark follow-up complete"
                              onClick={() => handleCompleteFollowUp(fu.id)}
                              className="text-green-600 hover:text-green-700"
                            >
                              <CheckCircle className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label="Cancel follow-up"
                              onClick={() => handleCancelFollowUp(fu.id)}
                              className="text-gray-400 hover:text-red-500"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {lead.business.website && (
                <a href={lead.business.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-blue-600 hover:underline">
                  <Globe className="h-4 w-4" />
                  Website
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {lead.business.phone && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Phone className="h-4 w-4" />
                  {lead.business.phone}
                </div>
              )}
              {lead.business.email && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Mail className="h-4 w-4" />
                  {lead.business.email}
                </div>
              )}
              {lead.business.address && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <MapPin className="h-4 w-4" />
                  {lead.business.address}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recipient consent</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-relaxed text-gray-600">
                Outreach can only be sent after you confirm this recipient opted in to hear from
                you. Recording an opt-out also adds the address to your suppression list.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={lead?.consentStatus === "OPTED_IN" ? "default" : "secondary"}>
                  {lead?.consentStatus === "OPTED_IN"
                    ? "Opted in"
                    : lead?.consentStatus === "OPTED_OUT"
                      ? "Opted out"
                      : "Not verified"}
                </Badge>
                {lead?.consentAt && (
                  <span className="text-xs text-gray-500">
                    Recorded {formatDateOnly(lead.consentAt)}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => handleConsent("OPTED_IN")}>
                  Confirm opt-in
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleConsent("OPTED_OUT")}>
                  Mark opted out
                </Button>
              </div>
              {lead?.consentSource && (
                <p className="text-xs text-gray-500">Source: {lead.consentSource}</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tags</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {tagsLoading ? (
                <div className="flex items-center justify-center py-4">
                  <div className="h-5 w-5 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1">
                        {tag}
                        <button
                          type="button"
                          aria-label={`Remove tag ${tag}`}
                          onClick={() => handleRemoveTag(tag)}
                          className="ml-1 text-gray-400 hover:text-red-500"
                        >
                          ×
                        </button>
                      </Badge>
                    ))}
                    {tags.length === 0 && <p className="text-sm text-gray-500">No tags yet</p>}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add tag..."
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddTag())}
                    />
                    <Button size="sm" onClick={handleAddTag} disabled={!newTag.trim()}>Add</Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Schedule Follow-up
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                type="datetime-local"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
              />
              <Button size="sm" onClick={handleScheduleFollowUp} disabled={!followUpDate}>
                <Clock className="mr-2 h-3 w-3" />
                Schedule
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Map</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex h-40 items-center justify-center rounded-lg bg-gray-50">
                <MapPin className="h-8 w-8 text-gray-300" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
