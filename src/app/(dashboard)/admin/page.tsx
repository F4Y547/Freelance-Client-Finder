"use client"
import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useToast } from "@/components/ui/toast"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Users,
  Shield,
  Activity,
  TrendingUp,
  Mail,
  Database,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react"

interface AdminStats {
  totalUsers: number
  activeUsers: number
  totalLeads: number
  totalCampaigns: number
  totalOutreach: number
  revenue: number
}

interface SuppressionEntry {
  id: string
  email: string
  reason: string | null
  source: string | null
  createdAt: string
}

interface AuditLogEntry {
  id: string
  action: string
  resource: string
  resourceId: string | null
  details: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

export default function AdminPage() {
  const { addToast } = useToast()
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [suppressions, setSuppressions] = useState<SuppressionEntry[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [auditPage, setAuditPage] = useState(1)
const [auditError, setAuditError] = useState<string | null>(null)
const [suppressionError, setSuppressionError] = useState<string | null>(null)
  const [auditTotal, setAuditTotal] = useState(0)
  const [newEmail, setNewEmail] = useState("")
  const [newReason, setNewReason] = useState("")
  const [loading, setLoading] = useState(true)
  const [forbidden, setForbidden] = useState(false)
  const [statsError, setStatsError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/admin")
      .then(async (r) => {
        if (r.status === 403) {
          setForbidden(true)
          return null
        }
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => {
        setStats(d.stats ?? null)
        setStatsError(null)
      })
      .catch(() => {
        // Never present a failed stats load as an admin dashboard of zeroes.
        setStatsError("Couldn't load admin statistics.")
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    fetch("/api/admin/suppression")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => {
        setSuppressions(d.suppressions || [])
        setSuppressionError(null)
      })
      .catch(() => {
        // Do not present a failed load as an empty suppression list.
        setSuppressionError("Couldn't load the suppression list.")
      })
  }, [])

  useEffect(() => {
    fetch(`/api/admin/audit?page=${auditPage}`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((d) => {
        setAuditLogs(d.logs || [])
        setAuditTotal(d.total || 0)
        setAuditError(null)
      })
      .catch(() => {
        // Do not present a failed load as "no audit logs".
        setAuditError("Couldn't load the audit log.")
      })
  }, [auditPage])

  const handleAddSuppression = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newEmail) return
    try {
      const res = await fetch("/api/admin/suppression", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail, reason: newReason, source: "manual" }),
      })
      if (res.ok) {
        const data = await res.json()
        setSuppressions([data.suppression, ...suppressions])
        setNewEmail("")
        setNewReason("")
        addToast({ title: "Email suppressed", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to add suppression", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to add suppression", variant: "error" })
    }
  }

  const handleRemoveSuppression = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/suppression/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to remove suppression", variant: "error" })
        return
      }
      setSuppressions(suppressions.filter((s) => s.id !== id))
    } catch {
      addToast({ title: "Failed to remove suppression", variant: "error" })
    }
  }

  if (forbidden) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
        <p className="text-red-600" role="alert">
          You do not have admin access.
        </p>
        <p className="text-sm text-gray-500">
          Ask an existing administrator to grant you the ADMIN role.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
        <p className="text-gray-500">Platform overview and management</p>
      </div>

      {statsError && (
        <p className="text-sm text-red-600" role="alert">
          {statsError} The figures below are unavailable, not zero.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">Total Users</p>
              <Users className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {loading ? "..." : statsError ? "—" : stats?.totalUsers?.toLocaleString() || 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">Total Leads</p>
              <Activity className="h-4 w-4 text-green-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {loading ? "..." : statsError ? "-" : stats?.totalLeads?.toLocaleString() || 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">Outreach Sent</p>
              <Mail className="h-4 w-4 text-purple-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {loading ? "..." : statsError ? "-" : stats?.totalOutreach?.toLocaleString() || 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">Revenue</p>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {loading ? "..." : statsError ? "-" : `$${stats?.revenue?.toLocaleString() || 0}`}
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="suppression">
        <TabsList>
          <TabsTrigger value="suppression">
            <Shield className="mr-2 h-4 w-4" />
            Suppression
          </TabsTrigger>
          <TabsTrigger value="audit">
            <Clock className="mr-2 h-4 w-4" />
            Audit Log
          </TabsTrigger>
          <TabsTrigger value="providers">
            <Database className="mr-2 h-4 w-4" />
            Providers
          </TabsTrigger>
        </TabsList>

        <TabsContent value="suppression">
          <Card>
            <CardHeader>
              <CardTitle>Suppression List</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddSuppression} className="mb-4 flex gap-2">
                <Input
                  type="email"
                  placeholder="Email to suppress"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="flex-1"
                />
                <Input
                  placeholder="Reason (optional)"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit">Add</Button>
              </form>
              <div className="space-y-2">
                {suppressionError ? (
                  <p className="text-sm text-red-600" role="alert">
                    {suppressionError} Reload the page to try again.
                  </p>
                ) : suppressions.length === 0 ? (
                  <p className="text-sm text-gray-500">No suppressed emails</p>
                ) : (
                  suppressions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <p className="font-medium">{s.email}</p>
                        <p className="text-sm text-gray-500">
                          {s.reason && `${s.reason} · `}
                          Added {new Date(s.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Remove ${s.email} from the suppression list`}
                        onClick={() => handleRemoveSuppression(s.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle>Audit Log</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {auditError ? (
                  <p className="text-sm text-red-600" role="alert">
                    {auditError} Reload the page to try again.
                  </p>
                ) : auditLogs.length === 0 ? (
                  <p className="text-sm text-gray-500">No audit logs</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{log.action}</Badge>
                          <span className="text-sm font-medium">{log.resource}</span>
                          {log.resourceId && (
                            <span className="text-xs text-gray-400">{log.resourceId.slice(0, 8)}</span>
                          )}
                        </div>
                        <span className="text-xs text-gray-500">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {log.details && (
                        <pre className="mt-1 text-xs text-gray-500 overflow-auto">
                          {JSON.stringify(log.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
              {auditTotal > 50 && (
                <div className="mt-4 flex items-center justify-between">
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Previous audit page"
                    onClick={() => setAuditPage(Math.max(1, auditPage - 1))}
                    disabled={auditPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-sm text-gray-500">
                    Page {auditPage} of {Math.ceil(auditTotal / 50)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Next audit page"
                    onClick={() => setAuditPage(auditPage + 1)}
                    disabled={auditPage * 50 >= auditTotal}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="providers">
          <Card>
            <CardHeader>
              <CardTitle>Provider Status</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">Google Places</p>
                      <p className="text-sm text-gray-500">Business discovery</p>
                    </div>
                    <Badge variant="success">Active</Badge>
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">OpenStreetMap</p>
                      <p className="text-sm text-gray-500">Geocoding</p>
                    </div>
                    <Badge variant="success">Active</Badge>
                  </div>
                </div>
                <div className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">AI Provider</p>
                      <p className="text-sm text-gray-500">Outreach generation</p>
                    </div>
                    <Badge variant="outline">Template-based</Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
