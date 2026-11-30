"use client"
import { type FormEvent, useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Bell, LogOut, Search } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MobileNav } from "@/components/layout/mobile-nav"

export function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [unreadCount, setUnreadCount] = useState(0)
  const [name, setName] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch("/api/auth/me")
      .then((res) => {
        if (cancelled) return null
        // Only an explicit 401 means the session is dead (stale or revoked
        // token that middleware's signature check still passed). A 500 or
        // network failure is transient — do not bounce the user to login.
        if (res.status === 401) {
          router.replace("/login")
          return null
        }
        return res.ok ? res.json() : null
      })
      .then((data) => {
        if (!cancelled) setName(data?.user?.name ?? null)
      })
      .catch(() => {
        if (!cancelled) setName(null)
      })
    return () => {
      cancelled = true
    }
  }, [pathname, router])

  useEffect(() => {
    let cancelled = false
    fetch("/api/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) {
          setUnreadCount(typeof data?.unreadCount === "number" ? data.unreadCount : 0)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [pathname])

  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    const term = query.trim()
    if (!term) return
    router.push(`/find-clients?location=${encodeURIComponent(term)}`)
    setQuery("")
  }

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch {
      // Still navigate away even if the request fails; the session will be
      // rejected by middleware on the next request.
    }
    router.push("/login")
    router.refresh()
  }

  const initial = (name || "?").trim().charAt(0).toUpperCase()

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 md:px-6">
      <MobileNav />
      <form onSubmit={handleSearch} className="flex min-w-0 flex-1 items-center gap-4">
        <div className="relative w-full max-w-md min-w-0">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search location for new clients..."
            aria-label="Search a location to find clients"
            className="pl-10 bg-gray-50"
          />
        </div>
      </form>
      <div className="flex shrink-0 items-center gap-2 md:gap-4">
        <Link
          href="/notifications"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          <Button variant="ghost" size="icon" className="relative" aria-hidden="true" tabIndex={-1}>
            <Bell className="h-5 w-5 text-gray-600" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-medium text-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Button>
        </Link>
        <Avatar>
          <AvatarFallback className="bg-blue-100 text-blue-700" title={name || undefined}>
            {initial}
          </AvatarFallback>
        </Avatar>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleLogout}
          aria-label="Log out"
          title="Log out"
        >
          <LogOut className="h-5 w-5 text-gray-600" />
        </Button>
      </div>
    </header>
  )
}
