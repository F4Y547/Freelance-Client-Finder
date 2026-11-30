"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/toast"
import { formatDateOnly } from "@/lib/format"
import { Check, CreditCard, Zap, Building2 } from "lucide-react"

interface Plan {
  id: string
  name: string
  description: string | null
  price: number
  interval: string
  features: string[]
}

interface Subscription {
  id: string
  planId: string
  status: string
  currentPeriodEnd: string
  plan: Plan
}

const planIcons: Record<string, React.ReactNode> = {
  FREE: <CreditCard className="h-6 w-6" />,
  PRO: <Zap className="h-6 w-6" />,
  BUSINESS: <Building2 className="h-6 w-6" />,
}

const planColors: Record<string, string> = {
  FREE: "bg-gray-100 text-gray-600",
  PRO: "bg-blue-100 text-blue-600",
  BUSINESS: "bg-purple-100 text-purple-600",
}

export default function BillingPage() {
  const { addToast } = useToast()
  const [plans, setPlans] = useState<Plan[]>([])
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [subscribing, setSubscribing] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/billing")
        if (res.ok) {
          const data = await res.json()
          setPlans(data.plans)
          setSubscription(data.subscription)
        } else {
          // A failed request must not render as "no plans exist".
          setLoadError("Couldn't load plans. Please try again.")
        }
      } catch {
        setLoadError("Couldn't load plans. Check your connection and try again.")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  // Coming back from Stripe: say what happened, drop the query string, and
  // re-read the subscription because the webhook may have already activated it.
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("checkout")
    if (!status) return
    addToast(
      status === "success"
        ? { title: "Payment received — your plan updates momentarily", variant: "success" }
        : { title: "Checkout cancelled — you were not charged", variant: "default" }
    )
    window.history.replaceState({}, "", window.location.pathname)
    fetch("/api/billing")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setPlans(data.plans)
          setSubscription(data.subscription)
        }
      })
      .catch(() => {})
  }, [addToast])

  async function handleSubscribe(planId: string) {
    setSubscribing(planId)
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      })
      const data = await res.json()
      if (res.ok) {
        if (data.url) {
          addToast({ title: "Opening secure checkout…", variant: "default" })
          window.location.assign(data.url)
          return
        }
        addToast({ title: data.message || `Plan set to ${data.plan}`, variant: "success" })
        const billingRes = await fetch("/api/billing")
        if (billingRes.ok) {
          const billingData = await billingRes.json()
          setSubscription(billingData.subscription)
        }
      } else {
        addToast({ title: data.error || "Failed to subscribe", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to subscribe", variant: "error" })
    } finally {
      setSubscribing(null)
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-32 rounded bg-gray-200" />
        <div className="grid gap-6 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded bg-gray-200" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Billing</h1>
          <p className="text-gray-500">Manage your subscription and billing</p>
        </div>
        <Link href="/billing/usage" className={buttonVariants({ variant: "outline" })}>View usage</Link>
      </div>

      {subscription && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-blue-600">Current Plan</p>
                <p className="text-2xl font-bold text-blue-900">{subscription.plan.name}</p>
                <p className="text-sm text-blue-700">
                  Renews on {formatDateOnly(subscription.currentPeriodEnd)}
                </p>
              </div>
              <Badge variant="secondary" className="bg-blue-100 text-blue-700">
                {subscription.status}
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = subscription?.planId === plan.id
          const isFree = plan.name === "FREE"
          const displayName = plan.name.charAt(0) + plan.name.slice(1).toLowerCase()

          return (
            <Card key={plan.id} className={`relative ${isCurrent ? "border-blue-500 shadow-lg" : ""}`}>
              {isCurrent && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="bg-blue-500">Current Plan</Badge>
                </div>
              )}
              <CardHeader className="text-center">
                <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full ${planColors[plan.name] || "bg-gray-100"}`}>
                  {planIcons[plan.name] || <CreditCard className="h-6 w-6" />}
                </div>
                <CardTitle className="text-xl">{displayName}</CardTitle>
                <div className="mt-2">
                  <span className="text-3xl font-bold">${plan.price}</span>
                  {plan.price > 0 && <span className="text-gray-500">/mo</span>}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  {plan.features.map((feature, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-sm text-gray-600">
                      <Check className="h-4 w-4 text-green-500" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
                <Button
                  className="w-full"
                  variant={isCurrent ? "outline" : isFree ? "ghost" : "default"}
                  disabled={isCurrent || subscribing === plan.id}
                  onClick={() => handleSubscribe(plan.id)}
                >
                  {subscribing === plan.id ? "Subscribing..." : isCurrent ? "Current Plan" : isFree ? "Free" : "Upgrade"}
                </Button>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {loadError && !loading && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-red-600">{loadError}</p>
            <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {plans.length === 0 && !loadError && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-gray-500">No plans available at the moment.</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
