"use client"
import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

interface Analytics {
  leadsFound: number
  leadsByStatus: Record<string, number>
  totalRevenue: number
  conversionRate: number
  outreachByStatus: Record<string, number>
  monthlyLeads: { month: string; count: number }[]
  monthlyRevenue: { month: string; total: number }[]
  topServices: { name: string; count: number }[]
}

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchAnalytics() {
      try {
        const res = await fetch("/api/analytics")
        if (res.ok) {
          setData(await res.json())
        }
      } catch {
      } finally {
        setLoading(false)
      }
    }
    fetchAnalytics()
  }, [])

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex h-96 items-center justify-center text-gray-500">
        Failed to load analytics data.
      </div>
    )
  }

  const totalOutreach = Object.values(data.outreachByStatus).reduce((a, b) => a + b, 0)

  const maxLeadsMonth = Math.max(...data.monthlyLeads.map((m) => m.count), 1)
  const maxRevenueMonth = Math.max(...data.monthlyRevenue.map((m) => m.total), 1)

  const funnelStages = ["DRAFT", "CONTACTED", "REPLIED", "MEETING", "WON"]
  const funnelCounts = funnelStages.map((s) => data.leadsByStatus[s] ?? 0)
  const maxFunnel = Math.max(...funnelCounts, 1)

  const statusColors: Record<string, string> = {
    DRAFT: "bg-gray-400",
    CONTACTED: "bg-blue-500",
    REPLIED: "bg-yellow-500",
    MEETING: "bg-purple-500",
    WON: "bg-green-500",
    LOST: "bg-red-400",
    IGNORED: "bg-slate-300",
  }

  const maxStatus = Math.max(...Object.values(data.leadsByStatus), 1)

  const maxService = Math.max(...data.topServices.map((s) => s.count), 1)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
        <p className="text-gray-500">Track your pipeline and outreach performance</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-gray-500">Total Leads</p>
            <p className="mt-1 text-3xl font-bold text-gray-900">{data.leadsFound}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-gray-500">Revenue</p>
            <p className="mt-1 text-3xl font-bold text-green-600">
              ${data.totalRevenue.toLocaleString()}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-gray-500">Conversion Rate</p>
            <p className="mt-1 text-3xl font-bold text-gray-900">{data.conversionRate}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm font-medium text-gray-500">Outreach Sent</p>
            <p className="mt-1 text-3xl font-bold text-gray-900">{totalOutreach}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversion Funnel</CardTitle>
        </CardHeader>
        <CardContent>
          {(() => {
            const funnelData = [
              { label: "Total Leads", count: data.leadsFound },
              { label: "Qualified", count: data.leadsByStatus["QUALIFIED"] ?? data.leadsByStatus["DRAFT"] ?? 0 },
              { label: "Contacted", count: data.leadsByStatus["CONTACTED"] ?? 0 },
              { label: "Replied", count: data.leadsByStatus["REPLIED"] ?? 0 },
              { label: "Meeting", count: data.leadsByStatus["MEETING"] ?? 0 },
              { label: "Won", count: data.leadsByStatus["WON"] ?? 0 },
            ]
            const total = funnelData[0].count
            return (
              <div className="flex flex-col items-center gap-0">
                {funnelData.map((stage, i) => {
                  const pctOfTotal = total > 0 ? (stage.count / total) * 100 : 0
                  const prevCount = i > 0 ? funnelData[i - 1].count : stage.count
                  const convRate = i > 0 && prevCount > 0 ? ((stage.count / prevCount) * 100).toFixed(1) : null
                  const widthPct = 100 - i * 15
                  return (
                    <div key={stage.label} className="flex flex-col items-center w-full">
                      {i > 0 && (
                        <div className="flex items-center gap-2 py-1">
                          <div className="w-3 h-3 rotate-45 border-b-2 border-r-2 border-gray-300" />
                          <span className="text-xs font-medium text-gray-400">
                            {convRate}% conversion
                          </span>
                        </div>
                      )}
                      <div
                        className="relative flex items-center justify-center rounded-lg py-4 text-white font-semibold text-sm shadow-sm transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: ["#6366f1", "#818cf8", "#3b82f6", "#eab308", "#a855f7", "#22c55e"][i],
                        }}
                      >
                        <span className="relative z-10 flex flex-col items-center">
                          <span className="text-lg font-bold">{stage.count}</span>
                          <span className="text-xs opacity-90">{stage.label}</span>
                          <span className="text-xs opacity-75">{pctOfTotal.toFixed(1)}% of total</span>
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pipeline Funnel</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {funnelStages.map((stage, i) => {
              const count = funnelCounts[i]
              const pct = maxFunnel > 0 ? (count / maxFunnel) * 100 : 0
              return (
                <div key={stage} className="flex items-center gap-4">
                  <span className="w-28 shrink-0 text-sm font-medium text-gray-600">{stage}</span>
                  <div className="flex-1">
                    <div className="relative h-9 w-full overflow-hidden rounded-lg bg-gray-100">
                      <div
                        className="absolute inset-y-0 left-0 rounded-lg bg-blue-500"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="relative z-10 flex h-full items-center px-3 text-sm font-semibold text-white">
                        {count}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Leads</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2" style={{ height: 180 }}>
              {data.monthlyLeads.map((m) => {
                const h = maxLeadsMonth > 0 ? (m.count / maxLeadsMonth) * 140 : 0
                return (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-xs font-medium text-gray-700">{m.count}</span>
                    <div
                      className="w-full rounded-t bg-blue-500"
                      style={{ height: Math.max(h, 4) }}
                    />
                    <span className="truncate text-xs text-gray-500">{m.month}</span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2" style={{ height: 180 }}>
              {data.monthlyRevenue.map((m) => {
                const h = maxRevenueMonth > 0 ? (m.total / maxRevenueMonth) * 140 : 0
                return (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-xs font-medium text-gray-700">
                      ${m.total.toLocaleString()}
                    </span>
                    <div
                      className="w-full rounded-t bg-green-500"
                      style={{ height: Math.max(h, 4) }}
                    />
                    <span className="truncate text-xs text-gray-500">{m.month}</span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Leads by Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {Object.entries(data.leadsByStatus)
              .sort((a, b) => b[1] - a[1])
              .map(([status, count]) => {
                const pct = maxStatus > 0 ? (count / maxStatus) * 100 : 0
                return (
                  <div key={status} className="flex items-center gap-4">
                    <Badge variant="outline" className="w-28 justify-center">
                      {status}
                    </Badge>
                    <div className="flex-1">
                      <div className="relative h-7 w-full overflow-hidden rounded bg-gray-100">
                        <div
                          className={`absolute inset-y-0 left-0 rounded ${statusColors[status] ?? "bg-gray-400"}`}
                          style={{ width: `${pct}%` }}
                        />
                        <span className="relative z-10 flex h-full items-center px-3 text-sm font-semibold text-gray-800">
                          {count}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top Services</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {data.topServices.map((s, i) => {
              const pct = maxService > 0 ? (s.count / maxService) * 100 : 0
              return (
                <div key={s.name} className="flex items-center gap-4">
                  <span className="w-8 text-sm font-bold text-gray-400">#{i + 1}</span>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-800">{s.name}</span>
                      <span className="text-sm font-semibold text-gray-600">{s.count} leads</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-indigo-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
