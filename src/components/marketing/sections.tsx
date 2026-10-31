import Image from "next/image"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { APP_ORIGIN } from "@/lib/site"
import {
  Search,
  MapPin,
  Mail,
  Star,
  Send,
  TrendingUp,
  BarChart,
  ArrowRight,
  CheckCircle,
  Trophy,
  Download,
  ChevronDown,
  User,
  Users,
  Briefcase,
  Check,
} from "lucide-react"

export type LandingPlan = {
  name: string
  description: string
  price: number
  features: string[]
}

export function displayPlanName(name: string): string {
  return name.charAt(0) + name.slice(1).toLowerCase()
}

const STEPS = [
  {
    icon: MapPin,
    title: "Search your niche",
    body: "Pick a keyword, choose a location, set your radius — real businesses from Google Maps land in your workspace in seconds.",
  },
  {
    icon: Star,
    title: "Qualify in seconds",
    body: "Every lead gets an opportunity score. Filter by rating, verified email or phone, and only spend time on the ones worth chasing.",
  },
  {
    icon: Trophy,
    title: "Reach out & close",
    body: "Draft personalized outreach from your own SMTP account, move deals across your pipeline, and watch the analytics roll in.",
  },
]

const FEATURES = [
  {
    icon: Search,
    title: "Map-powered discovery",
    body: "Keyword and location search with radius, category, and data filters — has website, has email, has phone, minimum rating.",
  },
  {
    icon: Mail,
    title: "Contact data you can use",
    body: "Emails and phone numbers surface with every business, so your first message has somewhere real to go.",
  },
  {
    icon: Star,
    title: "Opportunity scoring",
    body: "Each lead is scored and ranked, so you always know who to contact first — anywhere in the app, not just one screen.",
  },
  {
    icon: Send,
    title: "Campaigns & outreach",
    body: "Generate personalized drafts, keep your best templates close, and send from your own email account.",
  },
  {
    icon: TrendingUp,
    title: "A pipeline you will keep updated",
    body: "Track every deal from first touch to won with stages that mirror how you actually sell — new, contacted, proposal, closed.",
  },
  {
    icon: BarChart,
    title: "Analytics that matter",
    body: "Leads found, outreach sent, win rate, revenue — see what is working at a glance and double down on it.",
  },
]

const CAPABILITIES = [
  { icon: MapPin, label: "Google Maps discovery" },
  { icon: Mail, label: "Verified emails & phones" },
  { icon: Send, label: "Your own SMTP account" },
  { icon: Download, label: "CSV export" },
  { icon: Star, label: "Opportunity scoring" },
]

const AUDIENCES = [
  {
    icon: User,
    title: "Solo freelancers",
    body: "Keep a steady stream of local clients coming in while you stay heads-down on delivery work.",
  },
  {
    icon: Users,
    title: "Small agencies",
    body: "Give the whole team one shared pipeline — leads, stages, and outreach everyone can see.",
  },
  {
    icon: Briefcase,
    title: "Consultants & coaches",
    body: "Find businesses already looking for your expertise and open the conversation with real context.",
  },
]

const FAQS = [
  {
    q: "Where does the business data come from?",
    a: "ClientFinder runs searches against Google Maps for your keyword and location — name, category, rating, website, and publicly listed contact details — then stores them in your workspace.",
  },
  {
    q: "Is there really a free plan?",
    a: "Yes. The Free plan includes 50 leads a month, basic scoring, email templates, and CSV export — no card required.",
  },
  {
    q: "How does outreach send?",
    a: "Through the email account you connect — your own SMTP, your domain, your reputation. Templates and personalized drafts are generated for you before anything goes out.",
  },
  {
    q: "Can I change plans later?",
    a: "Anytime. Switch plans from the Billing page inside the app — changes take effect immediately.",
  },
  {
    q: "What happens to my data?",
    a: "Your leads, campaigns, and pipeline live in your ClientFinder workspace database — and you can export to CSV whenever you want.",
  },
]

export function CapabilitiesSection() {
  return (
    <section aria-label="Platform capabilities" className="border-y border-gray-100 bg-gray-50 py-5">
      <ul className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 text-sm font-medium text-gray-600 sm:px-6">
        {CAPABILITIES.map((capability) => (
          <li key={capability.label} className="flex items-center gap-2">
            <capability.icon className="h-4 w-4 text-blue-600" aria-hidden="true" />
            {capability.label}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function HowItWorksSection() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-20 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="how-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">
            How it works
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            From a blank search box to a booked call — three steps, one workspace.
          </p>
        </div>
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="relative rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
            >
              <span className="absolute right-5 top-5 text-sm font-bold text-gray-300">
                {`0${index + 1}`}
              </span>
              <step.icon className="h-8 w-8 text-blue-600" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function FeaturesSection() {
  return (
    <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-t border-gray-100 bg-gray-50 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="features-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">
            Everything between search and signed
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            No stitched-together tool stack. Discovery, scoring, outreach, and pipeline live in
            one place.
          </p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50">
                <feature.icon className="h-6 w-6 text-blue-600" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{feature.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function AudienceSection() {
  return (
    <section id="who-its-for" aria-labelledby="audience-heading" className="scroll-mt-20 border-t border-gray-100 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="audience-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">
            Built for people who sell their own work
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            No sales team required — ClientFinder fits how independents and small teams actually
            win clients.
          </p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {AUDIENCES.map((audience) => (
            <div
              key={audience.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50">
                <audience.icon className="h-6 w-6 text-blue-600" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold">{audience.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{audience.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function PricingSection({
  plans,
  popularPlanName,
}: {
  plans: LandingPlan[]
  popularPlanName?: string
}) {
  return (
    <section id="pricing" aria-labelledby="pricing-heading" className="scroll-mt-20 border-t border-gray-100 bg-gray-50 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="pricing-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">
            Simple, honest pricing
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            Start free. Upgrade when the pipeline proves itself — switch or cancel anytime from
            inside the app.
          </p>
        </div>
        <ul className="mt-12 grid gap-6 md:grid-cols-3">
          {plans.map((plan) => {
            const displayName = displayPlanName(plan.name)
            const popular = popularPlanName === plan.name
            return (
              <li
                key={plan.name}
                className={cn(
                  "relative flex flex-col rounded-2xl border bg-white p-6 shadow-sm",
                  popular
                    ? "border-blue-500 shadow-lg ring-1 ring-blue-500"
                    : "border-gray-200"
                )}
              >
                {popular ? (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">
                    Most popular
                  </span>
                ) : null}
                <h3 className="text-base font-semibold">{displayName}</h3>
                <p className="mt-1 text-sm text-gray-500">{plan.description}</p>
                <p className="mt-4">
                  <span className="text-4xl font-extrabold tracking-tight">${plan.price}</span>
                  {plan.price > 0 ? (
                    <span className="text-sm font-medium text-gray-500">/month</span>
                  ) : null}
                </p>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm text-gray-600">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <a
                  href={`${APP_ORIGIN}/register`}
                  className={cn(
                    buttonVariants({ variant: popular ? "default" : "outline" }),
                    "mt-6 w-full"
                  )}
                >
                  {plan.price > 0 ? `Choose ${displayName}` : "Start free"}
                </a>
              </li>
            )
          })}
        </ul>
        <p className="mt-8 text-center text-sm text-gray-500">
          All prices in USD per month. The free plan never expires.
        </p>
      </div>
    </section>
  )
}

export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 border-t border-gray-100 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="faq-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">
            Questions, answered
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            The things people ask before signing up.
          </p>
        </div>
        <div className="mx-auto mt-10 max-w-3xl space-y-3">
          {FAQS.map((faq) => (
            <details
              key={faq.q}
              className="group rounded-xl border border-gray-200 bg-gray-50 p-5"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                <h3 className="text-sm font-semibold text-gray-900">{faq.q}</h3>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">{faq.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

export function CtaSection() {
  return (
    <section aria-labelledby="cta-heading" className="bg-blue-600 py-16 md:py-20">
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        <h2 id="cta-heading" className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Your next client is already on the map
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-blue-100">
          Start on the free plan, run your first search today, and only upgrade when the pipeline
          proves itself.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={`${APP_ORIGIN}/register`}
            className={cn(
              buttonVariants({
                size: "lg",
                className: "bg-white text-blue-700 hover:bg-blue-50 focus-visible:ring-white",
              })
            )}
          >
            Create your free account
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href={`${APP_ORIGIN}/login`}
            className={cn(
              buttonVariants({
                variant: "outline",
                size: "lg",
                className: "border-blue-300 bg-transparent text-white hover:bg-blue-700 hover:text-white focus-visible:ring-white",
              })
            )}
          >
            Sign in
          </a>
        </div>
      </div>
    </section>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-gray-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 py-10 sm:px-6 md:flex-row">
        <div className="flex items-center gap-2">
          <Image src="/clientfinder.png" alt="" width={28} height={28} className="h-7 w-7" />
          <div>
            <p className="text-sm font-semibold">ClientFinder</p>
            <p className="text-xs text-gray-500">Find your next clients.</p>
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-gray-600">
          <a href="#how-it-works" className="hover:text-gray-900">
            How it works
          </a>
          <a href="#features" className="hover:text-gray-900">
            Features
          </a>
          <a href="#pricing" className="hover:text-gray-900">
            Pricing
          </a>
          <a href="#faq" className="hover:text-gray-900">
            FAQ
          </a>
          <a href="/terms" className="hover:text-gray-900">
            Terms
          </a>
          <a href="/privacy" className="hover:text-gray-900">
            Privacy
          </a>
          <a href={`${APP_ORIGIN}/login`} className="hover:text-gray-900">
            Sign in
          </a>
          <a href={`${APP_ORIGIN}/register`} className="font-medium text-blue-600 hover:text-blue-700">
            Get started free
          </a>
        </nav>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <CheckCircle className="h-4 w-4 text-green-600" aria-hidden="true" />
          <span>© 2026 ClientFinder</span>
        </div>
      </div>
    </footer>
  )
}
