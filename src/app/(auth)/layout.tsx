import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { LANDING_ORIGIN } from "@/lib/site"
import { CircleCheck, Sparkles, Zap } from "lucide-react"

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

const PERKS = [
  { icon: Zap, text: "Google Maps-powered discovery for your niche" },
  { icon: CircleCheck, text: "Opportunity scoring on every saved lead" },
  { icon: Sparkles, text: "Personalized outreach sent from your own SMTP account" },
]

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen bg-gray-50 text-gray-900">
      <aside className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-blue-700 p-10 text-white md:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-500/40 blur-3xl"
        />
        <Link
          href={LANDING_ORIGIN}
          className="relative -m-1 flex items-center gap-2.5 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <Image src="/clientfinder.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl" />
          <span className="text-xl font-bold tracking-tight">ClientFinder</span>
        </Link>
        <div className="relative my-10">
          <p className="max-w-md text-3xl font-extrabold leading-snug">
            Find your next clients <span className="text-blue-200">before your competitors do.</span>
          </p>
          <ul className="mt-8 space-y-4">
            {PERKS.map((perk) => (
              <li
                key={perk.text}
                className="flex items-start gap-3 text-sm leading-relaxed text-blue-100"
              >
                <perk.icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-200" aria-hidden="true" />
                {perk.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-200">
          Discovery, outreach, and pipeline in one workspace.
        </p>
      </aside>
      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        {children}
      </main>
    </div>
  )
}
