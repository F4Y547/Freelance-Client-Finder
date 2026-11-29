import Image from "next/image"
import { buttonVariants } from "@/components/ui/button"
import { SectionHeading } from "@/components/marketing/section-heading"
import { cn } from "@/lib/utils"
import { APP_ORIGIN } from "@/lib/site"
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  GitBranch,
  LockKeyhole,
  Mail,
  Search,
  Send,
  Server,
  Target,
  TrendingUp,
  User,
  Users,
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

const PAINS = [
  {
    icon: Search,
    title: "Searching maps by hand",
    body: "Keyword, city, radius, filters — repeated every morning, with results copied into a tab you will forget to close.",
  },
  {
    icon: ClipboardList,
    title: "Maintaining a spreadsheet",
    body: "Names, numbers, websites, and notes live in a file that never quite matches who you actually contacted.",
  },
  {
    icon: Mail,
    title: "Rewriting the same email",
    body: "Every prospect needs a personal note. Without context, the message sounds generic — and generic does not get replies.",
  },
]

const TOUR_STEPS = [
  {
    icon: Search,
    label: "01 / Discover",
    title: "Find the businesses already around you",
    body: "Search by keyword, city, radius, and category. ClientFinder pulls real businesses from Google Maps into a map and list you can actually work with.",
    bullets: [
      "Filter by rating, website, email, and phone",
      "Import or export CSV whenever you want",
      "See every result scored before you open it",
    ],
    image: "/images/find-clients.png",
    alt: "ClientFinder Find Clients screen with a map, filters, and a scored list of local businesses",
  },
  {
    icon: Target,
    label: "02 / Qualify",
    title: "Know who is worth contacting first",
    body: "Every business gets a transparent 100-point opportunity score across seven signals — with the evidence behind it, not a black box.",
    bullets: [
      "See why a lead scored the way it did",
      "Get a recommended service and suggested pitch",
      "Rescore any lead when new information arrives",
    ],
    image: "/images/dashboard.png",
    alt: "ClientFinder dashboard showing lead metrics, average opportunity score, and recent activity",
  },
  {
    icon: Send,
    label: "03 / Reach",
    title: "Send something that sounds like you",
    body: "Generate a personalized draft with any OpenAI-compatible model — or a proven template — then send it from your own SMTP mailbox.",
    bullets: [
      "Templates, A/B tests, and follow-up scheduling",
      "Your domain and your sending reputation",
      "Unsubscribe links and a suppression list built in",
    ],
    image: "/images/campaigns.png",
    alt: "ClientFinder campaigns screen with outreach campaigns and their performance",
  },
  {
    icon: GitBranch,
    label: "04 / Close",
    title: "Keep the pipeline honest",
    body: "Move deals through ten real stages, attach tasks and notes, and watch replies, win rate, and revenue accumulate in one place.",
    bullets: [
      "Status history on every lead",
      "Tasks, notes, tags, and follow-ups",
      "Analytics for leads, outreach, replies, and revenue",
    ],
    image: null,
    alt: "",
  },
]

const FEATURES = [
  {
    icon: Search,
    title: "Map-powered discovery",
    body: "Keyword and location search with radius, category, and data filters — not a generic contact list.",
  },
  {
    icon: Target,
    title: "Explainable opportunity scoring",
    body: "A 100-point score built from seven signals, with the reasoning and recommended service attached.",
  },
  {
    icon: Mail,
    title: "Outreach from your own mailbox",
    body: "Connect your SMTP account. Your domain, your delivery reputation, your voice — with password encryption at rest.",
  },
  {
    icon: Send,
    title: "Campaigns and templates",
    body: "Generate drafts, save your best templates, run A/B tests, and schedule follow-ups without leaving the workspace.",
  },
  {
    icon: TrendingUp,
    title: "A pipeline you will keep updated",
    body: "Ten stages from DRAFT to WON, with tasks, notes, tags, and a status history for every lead.",
  },
  {
    icon: BarChart3,
    title: "Analytics that matter",
    body: "Leads found, outreach sent, replies, win rate, and revenue — the numbers that tell you what to do next.",
  },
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
    body: "Give the whole team one shared view of leads, stages, and outreach instead of three spreadsheets.",
  },
  {
    icon: Briefcase,
    title: "Consultants & coaches",
    body: "Find businesses already looking for your expertise and open the conversation with real context.",
  },
]

const TRUST_ITEMS = [
  {
    icon: LockKeyhole,
    title: "Your credentials stay yours",
    body: "SMTP passwords are sealed with AES-256-GCM before they touch the database.",
  },
  {
    icon: Send,
    title: "Your mailbox, your domain",
    body: "Outreach sends through the account you connect, with unsubscribe links and a suppression list.",
  },
  {
    icon: Download,
    title: "Your data is portable",
    body: "Import and export CSV at any time. Nothing traps your prospect list inside the app.",
  },
  {
    icon: Server,
    title: "Yours to run",
    body: "One Node process backed by Postgres — deploy it on Vercel or self-host with your own database.",
  },
]

const FAQS = [
  {
    q: "Where does the business data come from?",
    a: "ClientFinder runs searches against Google Maps for your keyword and location — name, category, rating, website, and publicly listed contact details — then stores them in your workspace.",
  },
  {
    q: "Do I need my own email account?",
    a: "For outreach, yes. You connect your own SMTP mailbox so mail comes from your domain and your reputation. Password resets and transactional mail can go through a separate provider.",
  },
  {
    q: "Can I export or leave at any time?",
    a: "Yes. CSV import and export are available across discovery and leads, so your prospect list is never locked inside ClientFinder.",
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

export function BrowserFrame({
  src,
  alt,
  width,
  height,
  priority = false,
}: {
  src: string
  alt: string
  width: number
  height: number
  priority?: boolean
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl ring-1 ring-black/5">
      <div className="flex items-center gap-1.5 border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red-300" aria-hidden="true" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-300" aria-hidden="true" />
        <span className="h-2.5 w-2.5 rounded-full bg-green-300" aria-hidden="true" />
        <span className="ml-3 truncate text-xs text-gray-400">app.clientfinder.online</span>
      </div>
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(max-width: 768px) 100vw, 50vw"
        priority={priority}
        className="h-auto w-full"
      />
    </div>
  )
}

function PipelineBoard() {
  const columns = [
    { name: "New", count: 4, tone: "bg-gray-200" },
    { name: "Contacted", count: 3, tone: "bg-blue-100" },
    { name: "Proposal", count: 2, tone: "bg-amber-100" },
    { name: "Won", count: 1, tone: "bg-green-100" },
  ]
  const samples = ["Northside Studio", "Bright Dental", "Atlas Legal", "Harbor Cafe"]

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xl ring-1 ring-black/5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-gray-900">Pipeline</p>
        <span className="rounded-full bg-gray-100 px-2 py-1 text-[11px] font-medium text-gray-500">
          Illustrative view
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {columns.map((column) => (
          <div key={column.name} className="rounded-lg bg-gray-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-gray-700">{column.name}</p>
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-semibold text-gray-700",
                  column.tone
                )}
              >
                {column.count}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {Array.from({ length: column.count }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-md border border-gray-200 bg-white p-2 shadow-sm"
                >
                  <p className="truncate text-[11px] font-medium text-gray-800">
                    {samples[index % samples.length]}
                  </p>
                  <p className="mt-1 text-[10px] text-gray-400">
                    {index % 2 === 0 ? "Follow-up today" : "Replied"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ProblemSection() {
  return (
    <section aria-labelledby="problem-heading" className="border-t border-gray-100 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="problem-heading"
          eyebrow="The problem"
          title="Finding clients is a second job."
          description="The work you love gets squeezed between three manual chores."
        />
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {PAINS.map((pain, index) => (
            <div
              key={pain.title}
              className="rounded-2xl border border-gray-200 bg-gray-50 p-6"
            >
              <div className="flex items-center justify-between">
                <pain.icon className="h-7 w-7 text-blue-600" aria-hidden="true" />
                <span className="text-sm font-bold text-gray-300">{`0${index + 1}`}</span>
              </div>
              <h3 className="mt-5 text-base font-semibold text-gray-900">{pain.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{pain.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start gap-4 rounded-2xl border border-blue-100 bg-blue-50 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-base font-medium text-gray-900">
            ClientFinder collapses all three into one workspace.
          </p>
          <a href="#how-it-works" className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}>
            See how it works
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}

export function ProductTourSection() {
  return (
    <section id="how-it-works" aria-labelledby="tour-heading" className="scroll-mt-20 border-t border-gray-100 bg-gray-50 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="tour-heading"
          eyebrow="The product"
          title="From map search to signed client"
          description="Four steps. One workspace. No stitched-together tool stack."
        />
        <ol className="mt-14 space-y-16 md:space-y-24">
          {TOUR_STEPS.map((step, index) => (
            <li key={step.title} className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
              <div className={cn(index % 2 === 1 && "md:order-2")}>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
                  {step.label}
                </p>
                <step.icon className="mt-5 h-8 w-8 text-blue-600" aria-hidden="true" />
                <h3 className="mt-4 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
                  {step.title}
                </h3>
                <p className="mt-3 text-base leading-relaxed text-gray-600">{step.body}</p>
                <ul className="mt-5 space-y-2.5">
                  {step.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5 text-sm text-gray-700">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                      {bullet}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={cn(index % 2 === 1 && "md:order-1")}>
                {step.image ? (
                  <BrowserFrame src={step.image} alt={step.alt} width={1920} height={885} />
                ) : (
                  <PipelineBoard />
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function FeaturesSection() {
  return (
    <section id="features" aria-labelledby="features-heading" className="scroll-mt-20 border-t border-gray-100 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="features-heading"
          eyebrow="Capabilities"
          title="Everything between search and signed"
          description="Discovery, scoring, outreach, and pipeline live in one place."
        />
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50">
                <feature.icon className="h-6 w-6 text-blue-600" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-gray-900">{feature.title}</h3>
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
    <section id="who-its-for" aria-labelledby="audience-heading" className="scroll-mt-20 border-t border-gray-100 bg-gray-50 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="audience-heading"
          eyebrow="Who it's for"
          title="Built for people who sell their own work"
          description="No sales team required — ClientFinder fits how independents and small teams actually win clients."
        />
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {AUDIENCES.map((audience) => (
            <div
              key={audience.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50">
                <audience.icon className="h-6 w-6 text-blue-600" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-gray-900">{audience.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{audience.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function TrustSection() {
  return (
    <section aria-labelledby="trust-heading" className="border-y border-gray-100 bg-white py-14 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="trust-heading"
          eyebrow="Ownership"
          title="Your leads. Your mailbox. Your data."
          description="ClientFinder is a tool you run, not a platform that holds your pipeline hostage."
        />
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_ITEMS.map((item) => (
            <div key={item.title} className="flex gap-3">
              <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-gray-900">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{item.body}</p>
              </div>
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
    <section id="pricing" aria-labelledby="pricing-heading" className="scroll-mt-20 bg-gray-50 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="pricing-heading"
          eyebrow="Pricing"
          title="Simple, honest pricing"
          description="Start free. Upgrade when the pipeline proves itself — switch or cancel anytime from inside the app."
        />
        <ul className="mt-12 grid gap-6 md:grid-cols-3">
          {plans.map((plan) => {
            const displayName = displayPlanName(plan.name)
            const popular = popularPlanName === plan.name
            return (
              <li
                key={plan.name}
                className={cn(
                  "relative flex flex-col rounded-2xl border bg-white p-6 shadow-sm",
                  popular ? "border-blue-500 shadow-lg ring-1 ring-blue-500" : "border-gray-200"
                )}
              >
                {popular ? (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">
                    Most popular
                  </span>
                ) : null}
                <h3 className="text-base font-semibold text-gray-900">{displayName}</h3>
                <p className="mt-1 text-sm text-gray-500">{plan.description}</p>
                <p className="mt-4">
                  <span className="text-4xl font-extrabold tracking-tight text-gray-900">
                    ${plan.price}
                  </span>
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
          All prices in USD per month. The free plan never expires and needs no card.
        </p>
      </div>
    </section>
  )
}

export function FaqSection() {
  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 border-t border-gray-100 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading
          id="faq-heading"
          eyebrow="FAQ"
          title="Questions, answered"
          description="The things people ask before signing up."
        />
        <div className="mx-auto mt-10 max-w-3xl space-y-3">
          {FAQS.map((faq) => (
            <details key={faq.q} className="group rounded-xl border border-gray-200 bg-gray-50 p-5">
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
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2">
              <Image src="/clientfinder.png" alt="" width={32} height={32} className="h-8 w-8" />
              <span className="text-base font-bold tracking-tight text-gray-900">ClientFinder</span>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-gray-500">
              Find businesses. Get clients. Grow.
            </p>
          </div>
          <nav aria-label="Product links">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-900">Product</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-gray-600">
              <li><a href="#how-it-works" className="hover:text-gray-900">How it works</a></li>
              <li><a href="#features" className="hover:text-gray-900">Features</a></li>
              <li><a href="#pricing" className="hover:text-gray-900">Pricing</a></li>
              <li><a href="#faq" className="hover:text-gray-900">FAQ</a></li>
            </ul>
          </nav>
          <nav aria-label="Legal links">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-900">Legal</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-gray-600">
              <li><a href="/terms" className="hover:text-gray-900">Terms</a></li>
              <li><a href="/privacy" className="hover:text-gray-900">Privacy</a></li>
              <li><a href="/refund" className="hover:text-gray-900">Refund policy</a></li>
            </ul>
          </nav>
          <nav aria-label="Account links">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-900">Account</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-gray-600">
              <li><a href={`${APP_ORIGIN}/login`} className="hover:text-gray-900">Sign in</a></li>
              <li>
                <a href={`${APP_ORIGIN}/register`} className="font-medium text-blue-600 hover:text-blue-700">
                  Get started free
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <div className="mt-10 flex items-center gap-1.5 border-t border-gray-200 pt-6 text-xs text-gray-500">
          <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden="true" />
          <span>© 2026 ClientFinder</span>
        </div>
      </div>
    </footer>
  )
}
