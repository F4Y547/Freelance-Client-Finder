"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buttonVariants } from "@/components/ui/button"

type Usage = {
  plan: string
  day: string
  limits: Record<string, number>
  used: Record<string, number>
}

export default function UsagePage() {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/usage")
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("load failed"))))
        .then((data: Usage) => setUsage(data))
        .catch(() => setError("Couldn't load usage. Check your connection and try again."))
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  const labels: Record<string, string> = {
    search: "Business searches",
    lead: "Leads saved",
    ai: "AI drafts & qualifications",
    send: "Emails sent",
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Usage</h1>
          <p className="text-sm text-gray-500">Today&apos;s limits for your current plan.</p>
        </div>
        <Link href="/billing" className={buttonVariants({ variant: "outline" })}>Manage plan</Link>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : !usage ? (
        <div className="h-48 rounded bg-gray-100" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{usage.plan} plan · {usage.day}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {Object.entries(labels).map(([key, label]) => {
              const used = usage.used[key] ?? 0
              const limit = usage.limits[key] ?? 0
              const percentage = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
              return (
                <div key={key}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{label}</span>
                    <span className="text-gray-500">{used} / {limit}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded bg-gray-100">
                    <div className="h-full bg-blue-600" style={{ width: `${percentage}%` }} />
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
