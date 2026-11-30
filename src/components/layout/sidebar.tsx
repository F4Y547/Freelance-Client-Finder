"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Search,
  Users,
  Target,
  Mail,
  BarChart3,
  User,
  Settings,
  Zap,
  CreditCard,
  Inbox,
  ShieldCheck,
  Bell,
} from "lucide-react"

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Find Clients", href: "/find-clients", icon: Search },
  { name: "Leads", href: "/leads", icon: Users },
  { name: "Campaigns", href: "/campaigns", icon: Target },
  { name: "Outreach", href: "/outreach", icon: Mail },
  { name: "Pipeline", href: "/pipeline", icon: Zap },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
]

const secondaryNav = [
  { name: "Notifications", href: "/notifications", icon: Bell },
  { name: "Profile", href: "/profile", icon: User },
  { name: "Email accounts", href: "/email-accounts", icon: Inbox },
  { name: "Billing", href: "/billing", icon: CreditCard },
  { name: "Settings", href: "/settings", icon: Settings },
]

export function Sidebar() {
  const pathname = usePathname()
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setIsAdmin(data?.user?.role === "ADMIN")
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Admin stays hidden until the session says otherwise: a link that always
  // lands on "access denied" is noise for everyone who is not an admin.
  const navItems = isAdmin
    ? [...secondaryNav, { name: "Admin", href: "/admin", icon: ShieldCheck }]
    : secondaryNav

  return (
    <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-gray-200 bg-white md:flex">
      <div className="flex h-16 items-center gap-3 border-b border-gray-200 px-6">
        <Image src="/clientfinder.png" alt="ClientFinder" width={36} height={36} className="h-9 w-auto" />
        <span className="text-lg font-bold text-gray-900">ClientFinder</span>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {navigation.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/")
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              )}
            >
              <item.icon className={cn("h-5 w-5", isActive ? "text-blue-700" : "text-gray-400")} />
              {item.name}
            </Link>
          )
        })}
      </nav>
      <div className="border-t border-gray-200 px-3 py-4">
        {navItems.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              )}
            >
              <item.icon className={cn("h-5 w-5", isActive ? "text-blue-700" : "text-gray-400")} />
              {item.name}
            </Link>
          )
        })}
      </div>
    </aside>
  )
}
