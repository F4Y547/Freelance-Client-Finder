"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Search,
  Target,
  TrendingUp,
  Users,
  Mail,
  Calendar,
  Trophy,
  Zap,
  Bell,
  ArrowRight,
} from "lucide-react"

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-800",
  QUALIFIED: "bg-cyan-100 text-cyan-800",
  CONTACTED: "bg-blue-100 text-blue-800",
  REPLIED: "bg-green-100 text-green-800",
  INTERESTED: "bg-teal-100 text-teal-800",
  MEETING: "bg-purple-100 text-purple-800",
  PROPOSAL: "bg-indigo-100 text-indigo-800",
  WON: "bg-emerald-100 text-emerald-800",
  LOST: "bg-red-100 text-red-800",
  DO_NOT_CONTACT: "bg-gray-100 text-gray-500",
}

interface Analytics {
  leadsFound: number
  leadsContacted: number
  totalRevenue: number
  won: number
  avgScore: number
}

interface Lead {
  id: string
  status: string
  createdAt: string
  business: { name: string; category: { name: string } | null }
}

interface Profile {
  headline: string | null
  bio: string | null
  skills: unknown[]
  services: unknown[]
}

interface Notification {
  id: string
  type: string
  title: string
  body: string
  read: boolean
  createdAt: string
}

interface DashboardData {
  analytics: Analytics
  leads: Lead[]
  activeCampaigns: number
  notifications: Notification[]
  profile: Profile | null
}

async function fetchDashboardData(): Promise<DashboardData> {
  const getJson = async (url: string) => {
    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(res.status === 401 ? "unauthorized" : `request failed: ${url}`)
    }
    return res.json()
  }
  const [a, l, c, n, p] = await Promise.all([
    getJson("/api/analytics"),
    getJson("/api/leads?pageSize=5"),
    getJson("/api/campaigns?summary=1"),
    getJson("/api/notifications?limit=5"),
    getJson("/api/profile"),
  ])
  return {
    analytics: a as Analytics,
    leads: (l?.leads || []).slice(0, 5),
    activeCampaigns: c?.active ?? 0,
    notifications: (n?.notifications || []).slice(0, 5),
    profile: (p?.profile || null) as Profile | null,
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message === "unauthorized"
    ? "Your session has expired. Please sign in again."
    : "Couldn't load dashboard data. Please try again."
}

export default function DashboardPage() {
  const [analytics, setAnalytics] = useState<Analytics | null>(null)
  const [leads, setLeads] = useState<Lead[]>([])
  const [activeCampaigns, setActiveCampaigns] = useState(0)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchDashboardData()
      .then((data) => {
        if (cancelled) return
        setAnalytics(data.analytics)
        setLeads(data.leads)
        setActiveCampaigns(data.activeCampaigns)
        setNotifications(data.notifications)
        setProfile(data.profile)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const retry = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDashboardData()
      setAnalytics(data.analytics)
      setLeads(data.leads)
      setActiveCampaigns(data.activeCampaigns)
      setNotifications(data.notifications)
      setProfile(data.profile)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const totalLeads = analytics ? analytics.leadsFound : leads.length
  const totalRevenue = analytics?.totalRevenue ?? 0
  const outreachSent = analytics?.leadsContacted ?? 0
  const profileComplete = Boolean(
    profile &&
      (profile.headline || profile.bio) &&
      profile.skills.length > 0 &&
      profile.services.length > 0
  )

  const markNotificationRead = async (id: string) => {
    const previous = notifications
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      })
      if (!res.ok) setNotifications(previous)
    } catch {
      setNotifications(previous)
    }
  }

  const statCards = [
    { label: "Total Leads", value: totalLeads, icon: Users, color: "text-blue-600", bg: "bg-blue-50" },
    { label: "Active Campaigns", value: activeCampaigns, icon: Target, color: "text-purple-600", bg: "bg-purple-50" },
    { label: "Outreach Sent", value: outreachSent, icon: Mail, color: "text-yellow-600", bg: "bg-yellow-50" },
    { label: "Revenue", value: `$${totalRevenue.toLocaleString()}`, icon: Trophy, color: "text-emerald-600", bg: "bg-emerald-50" },
    { label: "Avg Score", value: analytics ? analytics.avgScore.toFixed(1) : "—", icon: TrendingUp, color: "text-cyan-600", bg: "bg-cyan-50" },
  ]

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500">Find your next client.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/find-clients">
            <Button>
              <Search className="mr-2 h-4 w-4" />
              Find Businesses
            </Button>
          </Link>
          <Link href="/campaigns">
            <Button variant="outline">
              <Target className="mr-2 h-4 w-4" />
              Campaigns
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span>{error}</span>
          {error.includes("sign in") ? (
            <Link href="/login">
              <Button variant="outline" size="sm">Sign in</Button>
            </Link>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void retry()}>
              Retry
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <Card key={i}>
                <CardContent className="p-4">
                  <Skeleton className="h-4 w-20 mb-2" />
                  <Skeleton className="h-8 w-12" />
                </CardContent>
              </Card>
            ))
          : statCards.map((stat) => (
              <Card key={stat.label}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-gray-500">{stat.label}</p>
                    <div className={`rounded-lg p-2 ${stat.bg}`}>
                      <stat.icon className={`h-4 w-4 ${stat.color}`} />
                    </div>
                  </div>
                  <p className="mt-2 text-2xl font-bold text-gray-900">{error ? "—" : stat.value}</p>
                </CardContent>
              </Card>
            ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-red-500" />
              Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link href="/find-clients" className="block">
              <div className="flex items-center gap-3 rounded-lg border p-3 hover:bg-gray-50 cursor-pointer transition-colors">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                  <Search className="h-5 w-5 text-blue-600" />
                </div>
                <div className="flex-1">
                  <p className="font-medium text-gray-900">Find New Businesses</p>
                  <p className="text-sm text-gray-500">Search for potential clients</p>
                </div>
                <ArrowRight className="h-4 w-4 text-gray-400" />
              </div>
            </Link>
            <Link href="/pipeline" className="block">
              <div className="flex items-center gap-3 rounded-lg border p-3 hover:bg-gray-50 cursor-pointer transition-colors">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                  <TrendingUp className="h-5 w-5 text-green-600" />
                </div>
                <div className="flex-1">
                  <p className="font-medium text-gray-900">View Pipeline</p>
                  <p className="text-sm text-gray-500">Manage your lead pipeline</p>
                </div>
                <ArrowRight className="h-4 w-4 text-gray-400" />
              </div>
            </Link>
            <Link href="/outreach" className="block">
              <div className="flex items-center gap-3 rounded-lg border p-3 hover:bg-gray-50 cursor-pointer transition-colors">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange-100">
                  <Mail className="h-5 w-5 text-orange-600" />
                </div>
                <div className="flex-1">
                  <p className="font-medium text-gray-900">Draft Outreach</p>
                  <p className="text-sm text-gray-500">Generate personalized emails</p>
                </div>
                <ArrowRight className="h-4 w-4 text-gray-400" />
              </div>
            </Link>
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-500" />
              Recent Leads
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
              </div>
            ) : leads.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-4">No leads yet</p>
            ) : (
              <div className="space-y-2">
                {leads.map((lead) => (
                  <Link key={lead.id} href={`/leads/${lead.id}`} className="block">
                    <div className="flex items-center justify-between rounded-lg border p-3 hover:bg-gray-50">
                      <div>
                        <p className="font-medium text-sm text-gray-900">{lead.business?.name}</p>
                        <p className="text-xs text-gray-500">{lead.business?.category?.name}</p>
                      </div>
                      <Badge className={STATUS_COLORS[lead.status] || "bg-gray-100 text-gray-800"}>
                        {lead.status}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-yellow-500" />
              Notifications
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
              </div>
            ) : notifications.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-4">No notifications</p>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className={`block w-full rounded-lg border p-3 text-left transition-colors hover:bg-gray-50 ${n.read ? "" : "bg-blue-50"}`}
                  >
                    <p className="font-medium text-sm text-gray-900">{n.title}</p>
                    <p className="text-xs text-gray-500">{n.body}</p>
                    <p className="text-xs text-gray-400 mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-purple-500" />
            Getting Started
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { step: 1, title: "Complete profile", done: profileComplete },
              { step: 2, title: "Search businesses", done: totalLeads > 0 },
              { step: 3, title: "Save leads", done: totalLeads > 0 },
              { step: 4, title: "Generate outreach", done: outreachSent > 0 },
              { step: 5, title: "Close deals", done: totalRevenue > 0 },
            ].map((item) => (
              <div key={item.step} className="flex items-center gap-2">
                <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${item.done ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                  {item.done ? "✓" : item.step}
                </div>
                <span className={`text-sm ${item.done ? "text-gray-500" : "text-gray-900"}`}>{item.title}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
