import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { db } from "@/lib/db"
import { cn } from "@/lib/utils"
import { APP_ORIGIN } from "@/lib/site"
import { ArrowRight } from "lucide-react"
import { MobileNav } from "@/components/marketing/mobile-nav"
import {
  AudienceSection,
  BrowserFrame,
  CtaSection,
  FaqSection,
  FeaturesSection,
  PricingSection,
  ProblemSection,
  ProductTourSection,
  SiteFooter,
  TrustSection,
  type LandingPlan,
} from "@/components/marketing/sections"

export const metadata: Metadata = {
  title: "ClientFinder — Find your next clients before your competitors do",
  description:
    "Turn Google Maps searches into scored leads, personalized outreach, and a pipeline that closes — in one workspace built for freelancers and small agencies.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "ClientFinder — Find your next clients",
    description:
      "Turn Google Maps searches into scored leads, send outreach from your own email account, and close deals from one pipeline.",
    url: "/",
    siteName: "ClientFinder",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ClientFinder — Find your next clients",
    description:
      "Turn Google Maps searches into scored leads, send outreach from your own email account, and close deals from one pipeline.",
  },
}

const FALLBACK_PLANS: LandingPlan[] = [
  {
    name: "FREE",
    description: "Get started with basic features",
    price: 0,
    features: ["50 leads/month", "Basic scoring", "Email templates", "CSV export"],
  },
  {
    name: "PRO",
    description: "Advanced features for growing freelancers",
    price: 29,
    features: [
      "Unlimited leads",
      "Advanced scoring",
      "A/B testing",
      "Priority support",
      "API access",
      "Custom templates",
    ],
  },
  {
    name: "BUSINESS",
    description: "Full platform access for teams",
    price: 79,
    features: [
      "Everything in Pro",
      "Team collaboration",
      "Custom integrations",
      "Dedicated support",
      "SLA guarantee",
      "White-label options",
    ],
  },
]

function parseFeatures(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((f): f is string => typeof f === "string") : []
  } catch {
    return []
  }
}

async function loadPlans(): Promise<LandingPlan[]> {
  try {
    const rows = await db.billingPlan.findMany({
      where: { isActive: true },
      orderBy: { price: "asc" },
    })
    if (!rows.length) return FALLBACK_PLANS
    return rows.map((row) => ({
      name: row.name,
      description: row.description ?? "",
      price: row.price,
      features: parseFeatures(row.features),
    }))
  } catch {
    return FALLBACK_PLANS
  }
}

export default async function LandingPage() {
  const plans = await loadPlans()
  const popularPlanName = plans.find((plan) => plan.price > 0)?.name

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-gray-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <Image src="/clientfinder.png" alt="" width={32} height={32} className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight">ClientFinder</span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            <a href="#how-it-works" className="text-sm font-medium text-gray-600 hover:text-gray-900">
              How it works
            </a>
            <a href="#features" className="text-sm font-medium text-gray-600 hover:text-gray-900">
              Features
            </a>
            <a href="#pricing" className="text-sm font-medium text-gray-600 hover:text-gray-900">
              Pricing
            </a>
            <a href="#faq" className="text-sm font-medium text-gray-600 hover:text-gray-900">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <a
              href={`${APP_ORIGIN}/login`}
              className={cn(buttonVariants({ variant: "ghost" }), "hidden sm:inline-flex")}
            >
              Sign in
            </a>
            <a href={`${APP_ORIGIN}/register`} className={cn(buttonVariants(), "px-3 sm:px-4")}>
              <span className="sm:hidden">Get started</span>
              <span className="hidden sm:inline">Get started free</span>
            </a>
            <MobileNav />
          </div>
        </div>
      </header>

      <main id="main">
        <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white">
          <div aria-hidden="true" className="landing-grid pointer-events-none absolute inset-0 opacity-70" />
          <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 text-center sm:px-6 md:pb-24 md:pt-20">
            <p className="mx-auto inline-flex items-center rounded-full border border-blue-200 bg-white/80 px-4 py-1.5 text-xs font-semibold text-blue-700">
              Built for freelancers &amp; small agencies
            </p>
            <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl md:text-6xl">
              Find your next clients{" "}
              <span className="text-blue-600">before your competitors do</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-gray-600">
              ClientFinder turns Google Maps searches into scored, organized leads — then helps you
              reach out, track replies, and close deals from one pipeline.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a href={`${APP_ORIGIN}/register`} className={cn(buttonVariants({ size: "lg" }))}>
                Start free — no card needed
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#how-it-works" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
                See how it works
              </a>
            </div>
            <p className="mt-4 text-sm text-gray-500">Free plan available · Set up in under two minutes</p>

            <div className="relative mx-auto mt-12 max-w-5xl md:mt-16">
              <BrowserFrame
                src="/images/hero-dashboard.png"
                alt="The ClientFinder dashboard showing total leads, active campaigns, average score, quick actions, recent leads, and notifications"
                width={1440}
                height={900}
                priority
              />
              <div className="absolute left-3 top-12 hidden rounded-lg border border-gray-200 bg-white/95 px-3 py-2 text-left shadow-lg backdrop-blur lg:block">
                <p className="text-[11px] font-semibold text-gray-900">50 leads / month</p>
                <p className="text-[10px] text-gray-500">on the free plan</p>
              </div>
              <div className="absolute right-3 bottom-12 hidden rounded-lg border border-gray-200 bg-white/95 px-3 py-2 text-left shadow-lg backdrop-blur lg:block">
                <p className="text-[11px] font-semibold text-gray-900">Your own SMTP</p>
                <p className="text-[10px] text-gray-500">your domain, your reputation</p>
              </div>
            </div>
          </div>
        </section>

        <ProblemSection />
        <ProductTourSection />
        <FeaturesSection />
        <AudienceSection />
        <TrustSection />
        <PricingSection plans={plans} popularPlanName={popularPlanName} />
        <FaqSection />
        <CtaSection />
      </main>

      <SiteFooter />
    </div>
  )
}
