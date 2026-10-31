"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/toast"
import { useLatestRequest } from "@/hooks/useLatestRequest"
import {
  Users,
  Mail,
  Calendar,
  Trophy,
  XCircle,
  ArrowRight,
  Clock,
  CheckCircle,
  Send,
  ArrowUpRight,
  Bell,
  AlertTriangle,
} from "lucide-react"

function getRelativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 60) return "just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 30) return `${diffDay}d ago`
  return new Date(dateStr).toLocaleDateString()
}

interface NotificationItem {
  id: string
  type: string
  title: string
  body: string
  createdAt: string
}

interface Activity {
  id: string
  type: string
  description: string
  timestamp: string
  icon: typeof Clock
  iconColor: string
  iconBg: string
}

const PIPELINE_STAGES = [
  { name: "DRAFT", color: "bg-gray-100", borderColor: "border-gray-300", icon: Users, label: "New" },
  { name: "QUALIFIED", color: "bg-blue-50", borderColor: "border-blue-300", icon: Users, label: "Qualified" },
  { name: "CONTACTED", color: "bg-yellow-50", borderColor: "border-yellow-300", icon: Mail, label: "Contacted" },
  { name: "REPLIED", color: "bg-cyan-50", borderColor: "border-cyan-300", icon: Mail, label: "Replied" },
  { name: "INTERESTED", color: "bg-green-50", borderColor: "border-green-300", icon: Users, label: "Interested" },
  { name: "MEETING", color: "bg-purple-50", borderColor: "border-purple-300", icon: Calendar, label: "Meeting" },
  { name: "PROPOSAL", color: "bg-indigo-50", borderColor: "border-indigo-300", icon: Send, label: "Proposal" },
  { name: "DO_NOT_CONTACT", color: "bg-slate-100", borderColor: "border-slate-300", icon: XCircle, label: "Do not contact" },
  { name: "WON", color: "bg-emerald-50", borderColor: "border-emerald-300", icon: Trophy, label: "Won" },
  { name: "LOST", color: "bg-red-50", borderColor: "border-red-300", icon: XCircle, label: "Lost" },
]

// The "move to next stage" arrow follows the happy path only. DO_NOT_CONTACT
// and LOST sit between PROPOSAL and WON in PIPELINE_STAGES, so using column
// order would turn a Proposal into Do-Not-Contact on one click.
const HAPPY_PATH = [
  "DRAFT",
  "QUALIFIED",
  "CONTACTED",
  "REPLIED",
  "INTERESTED",
  "MEETING",
  "PROPOSAL",
  "WON",
]

function buildActivities(notifications: NotificationItem[], leads: Lead[]): Activity[] {
  const activities: Activity[] = []

  for (const n of notifications) {
    const iconMap: Record<string, { icon: typeof Clock; color: string; bg: string }> = {
      lead_created: { icon: CheckCircle, color: "text-emerald-600", bg: "bg-emerald-100" },
      outreach_sent: { icon: Send, color: "text-blue-600", bg: "bg-blue-100" },
      status_changed: { icon: ArrowUpRight, color: "text-purple-600", bg: "bg-purple-100" },
      follow_up: { icon: Calendar, color: "text-orange-600", bg: "bg-orange-100" },
    }
    const mapped = iconMap[n.type] || { icon: Bell, color: "text-gray-600", bg: "bg-gray-100" }
    activities.push({
      id: `n-${n.id}`,
      type: n.type,
      description: n.title,
      timestamp: n.createdAt,
      icon: mapped.icon,
      iconColor: mapped.color,
      iconBg: mapped.bg,
    })
  }

  for (const lead of leads.slice(0, 10)) {
    activities.push({
      id: `l-${lead.id}`,
      type: "lead_saved",
      description: `${lead.business.name} saved as lead`,
      timestamp: lead.createdAt,
      icon: CheckCircle,
      iconColor: "text-emerald-600",
      iconBg: "bg-emerald-100",
    })
  }

  return activities
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 10)
}

interface Lead {
  id: string
  status: string
  createdAt: string
  business: { name: string }
  opportunity: { score: number; recommendedService: string | null } | null
}

export default function PipelinePage() {
  const router = useRouter()
  const { addToast } = useToast()
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [activities, setActivities] = useState<Activity[]>([])
  const [activitiesLoading, setActivitiesLoading] = useState(true)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverStage, setDragOverStage] = useState<string | null>(null)
  const dragEndedAt = useRef(0)

  const [loadError, setLoadError] = useState<string | null>(null)
  const track = useLatestRequest()

  useEffect(() => {
    const request = track()
    Promise.all([
      fetch("/api/leads?pageSize=500").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`leads ${r.status}`)))).catch((e) => e),
      fetch("/api/notifications").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`notifications ${r.status}`)))).catch((e) => e),
    ]).then(([leadData, notifData]) => {
      if (!request.isLatest()) return
      if (leadData instanceof Error) {
        setLoadError("Couldn't load your leads.")
        return
      }
      const allLeads = leadData?.leads || []
      setLeads(allLeads)
      setLoadError(null)
      // Activity is secondary: a failure here must not blank the board.
      const notifs = notifData instanceof Error ? [] : notifData?.notifications || []
      setActivities(buildActivities(notifs, allLeads))
    }).finally(() => {
      setLoading(false)
      setActivitiesLoading(false)
    })
  }, [track])

  async function moveLead(leadId: string, newStatus: string) {
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      })
      if (res.ok) {
        setLeads((prev) => prev.map((l) => l.id === leadId ? { ...l, status: newStatus } : l))
        addToast({ title: `Moved to ${newStatus}`, variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to move lead", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to move lead", variant: "error" })
    }
  }

  const grouped = PIPELINE_STAGES.map((stage) => ({
    ...stage,
    leads: leads.filter((l) => l.status === stage.name),
  }))

  if (loadError) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pipeline</h1>
          <p className="text-gray-500">Drag leads between stages to update status</p>
        </div>
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
              {loadError}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Your leads were not loaded, so the board below is empty. Reload the page to try again.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pipeline</h1>
          <p className="text-gray-500">Drag leads between stages to update status</p>
        </div>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-4 w-4 text-gray-500" />
            <h2 className="text-sm font-semibold text-gray-900">Recent Activity</h2>
          </div>
          {activitiesLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : activities.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-3">No recent activity</p>
          ) : (
            <div className="space-y-1">
              {activities.map((activity) => {
                const Icon = activity.icon
                return (
                  <div key={activity.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-50 transition-colors">
                    <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${activity.iconBg}`}>
                      <Icon className={`h-3.5 w-3.5 ${activity.iconColor}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-800 truncate">{activity.description}</p>
                    </div>
                    <span className="text-xs text-gray-400 shrink-0 whitespace-nowrap">
                      {getRelativeTime(activity.timestamp)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex gap-4 overflow-x-auto pb-4">
        {loading ? (
          PIPELINE_STAGES.map((stage) => (
            <div key={stage.name} className="w-64 flex-shrink-0">
              <div className={`rounded-t-lg border-b-2 ${stage.borderColor} ${stage.color} p-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-700">{stage.label}</span>
                  <Skeleton className="h-5 w-8" />
                </div>
              </div>
              <div className="min-h-[200px] space-y-2 rounded-b-lg border border-t-0 border-gray-200 bg-gray-50 p-2">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded" />
                ))}
              </div>
            </div>
          ))
        ) : (
          grouped.map((stage) => {
            const Icon = stage.icon
            const pathIdx = HAPPY_PATH.indexOf(stage.name)
            const nextStage =
              pathIdx >= 0 && pathIdx < HAPPY_PATH.length - 1
                ? HAPPY_PATH[pathIdx + 1] ?? null
                : null
            return (
              <div key={stage.name} className="w-64 flex-shrink-0">
                <div className={`rounded-t-lg border-b-2 ${stage.borderColor} ${stage.color} p-3`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-gray-600" />
                      <span className="text-sm font-semibold text-gray-700">{stage.label}</span>
                    </div>
                    <Badge variant="secondary">{stage.leads.length}</Badge>
                  </div>
                </div>
                <div
                  role="list"
                  aria-label={`${stage.label} stage`}
                  className={`min-h-[200px] space-y-2 rounded-b-lg border border-t-0 bg-gray-50 p-2 transition-colors ${
                    dragOverStage === stage.name
                      ? "border-blue-400 bg-blue-50"
                      : "border-gray-200"
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = "move"
                    if (dragOverStage !== stage.name) setDragOverStage(stage.name)
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDragOverStage((prev) => (prev === stage.name ? null : prev))
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const leadId = e.dataTransfer.getData("text/plain") || draggingId
                    setDragOverStage(null)
                    setDraggingId(null)
                    if (leadId) void moveLead(leadId, stage.name)
                  }}
                >
                  {stage.leads.map((lead) => (
                    <Card
                      key={lead.id}
                      role="listitem"
                      draggable
                      data-lead-id={lead.id}
                      aria-label={`${lead.business.name}, ${stage.label} stage. Press Enter to open, use the move button to advance the stage.`}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          router.push(`/leads/${lead.id}`)
                        }
                      }}
                      className={`cursor-grab transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:cursor-grabbing ${
                        draggingId === lead.id ? "opacity-40" : ""
                      }`}
                      onDragStart={(e) => {
                        setDraggingId(lead.id)
                        e.dataTransfer.effectAllowed = "move"
                        e.dataTransfer.setData("text/plain", lead.id)
                      }}
                      onDragEnd={() => {
                        dragEndedAt.current = Date.now()
                        setDraggingId(null)
                        setDragOverStage(null)
                      }}
                      onClick={() => {
                        if (Date.now() - dragEndedAt.current < 250) return
                        router.push(`/leads/${lead.id}`)
                      }}
                    >
                      <CardContent className="p-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-sm font-medium text-gray-900">{lead.business.name}</p>
                            {lead.opportunity?.recommendedService && (
                              <p className="text-xs text-gray-500">{lead.opportunity.recommendedService}</p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            {lead.opportunity && (
                              <div
                                className={`flex h-7 w-7 items-center justify-center rounded text-xs font-bold ${
                                  lead.opportunity.score >= 90 ? "bg-red-100 text-red-700" :
                                  lead.opportunity.score >= 80 ? "bg-orange-100 text-orange-700" :
                                  "bg-yellow-100 text-yellow-700"
                                }`}
                              >
                                {lead.opportunity.score}
                              </div>
                            )}
                            {nextStage && (
                              <button
                                className="rounded p-0.5 text-gray-300 transition-colors hover:text-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                onClick={(e) => { e.stopPropagation(); void moveLead(lead.id, nextStage) }}
                                aria-label={`Move ${lead.business.name} to ${nextStage}`}
                                title={`Move to ${nextStage}`}
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  {stage.leads.length === 0 && (
                    <div className="flex h-20 items-center justify-center text-sm text-gray-400">
                      No leads
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
