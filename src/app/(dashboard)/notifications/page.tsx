"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/toast"
import { formatDateTime } from "@/lib/format"

type Notification = {
  id: string
  type: string
  title: string
  body: string
  read: boolean
  createdAt: string
}

export default function NotificationsPage() {
  const { addToast } = useToast()
  const [items, setItems] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=100")
      if (!res.ok) throw new Error("load failed")
      const data = await res.json()
      setItems(data.notifications ?? [])
      setError(null)
    } catch {
      setError("Couldn't load notifications. Check your connection and try again.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Defer the fetch so state updates are not made synchronously in the
    // effect body (React's set-state-in-effect rule).
    const timer = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(timer)
  }, [load])

  async function markRead(id?: string) {
    const body = id ? { id } : { markAllRead: true }
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      addToast({ title: "Couldn't update notifications", variant: "error" })
      return
    }
    setItems((current) =>
      current.map((item) => (id && item.id !== id ? item : { ...item, read: true }))
    )
  }

  const unread = items.filter((item) => !item.read).length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Notifications</h1>
          <p className="text-sm text-gray-500">{unread} unread</p>
        </div>
        <Button variant="outline" onClick={() => markRead()} disabled={unread === 0}>
          Mark all as read
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded bg-gray-100" />)}
            </div>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-gray-500">No notifications yet.</p>
          ) : (
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-4 py-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-gray-900">{item.title}</p>
                      {!item.read && <Badge variant="default">New</Badge>}
                    </div>
                    <p className="text-sm text-gray-600">{item.body}</p>
                    <p className="text-xs text-gray-400">{formatDateTime(item.createdAt)}</p>
                  </div>
                  {!item.read && (
                    <Button variant="link" size="sm" onClick={() => markRead(item.id)}>
                      Mark read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
