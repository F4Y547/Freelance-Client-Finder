"use client"
import { useEffect, useState } from "react"
import type { WebsiteAnalysis } from "@/lib/ai"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"
import {
  ArrowLeft,
  MapPin,
  Globe,
  Phone,
  Mail,
  Star,
  Send,
  BookmarkPlus,
  ExternalLink,
  AlertTriangle,
  CheckCircle,
  TrendingUp,
  Target,
  Lightbulb,
} from "lucide-react"

interface BusinessDetail {
  id: string
  name: string
  category: { name: string } | null
  address: string | null
  city: string | null
  region: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
  phone: string | null
  website: string | null
  email: string | null
  rating: number | null
  reviewCount: number | null
  opportunity: {
    score: number
    priority: string
    recommendedService: string | null
    evidence: string[]
    reasoning: string[]
    suggestedPitch: string | null
    breakdown: {
      serviceRelevance: number
      businessNeedSignals: number
      contactability: number
      businessQuality: number
      locationFit: number
      websiteSignals: number
      dataFreshness: number
    }
  } | null
}

export default function BusinessDetailPage() {
  const params = useParams()
  const router = useRouter()
  const { addToast } = useToast()
  const [business, setBusiness] = useState<BusinessDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [notes, setNotes] = useState("")
  const [savedLeadId, setSavedLeadId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<WebsiteAnalysis | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [qualification, setQualification] = useState<{ verdict: string; confidence: number; reasons: string[]; source: string } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function fetchBusiness() {
      // Clear the previous business's state first, otherwise savedLeadId can
      // point at a different business and outreach gets generated for it.
      setBusiness(null)
      setSavedLeadId(null)
      setNotes("")
      setAnalysis(null)
      setLoading(true)
      try {
        const res = await fetch(`/api/businesses/${params.id}`)
        if (cancelled) return
        if (res.ok) {
          const data = await res.json()
          if (!cancelled) {
            // The API returns { business, opportunity } as siblings; the page
            // type expects opportunity nested on the business object.
            setBusiness({ ...data.business, opportunity: data.opportunity ?? null })
            setLoadError(null)
          }
        } else if (!cancelled) {
          setLoadError("Couldn't load this business.")
        }
      } catch {
        if (!cancelled) setLoadError("Couldn't load this business.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchBusiness()
    return () => {
      cancelled = true
    }
  }, [params.id])

  const ensureLead = async (): Promise<string | null> => {
    if (savedLeadId) return savedLeadId
    if (!business) return null

    // If the route changed while we were waiting, the cached id no longer applies.
    if (business.id !== params.id) return null

    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId: business.id, notes }),
    })

    if (!res.ok) {
      const data = await res.json().catch(() => null)
      addToast({ title: data?.error || "Failed to save lead", variant: "error" })
      return null
    }

    const data = await res.json()
    setSavedLeadId(data.lead?.id ?? null)
    return data.lead?.id ?? null
  }

  const handleSaveLead = async () => {
    try {
      if (savedLeadId) {
        addToast({ title: "Lead already saved", variant: "default" })
        return
      }
      const leadId = await ensureLead()
      if (leadId) {
        addToast({ title: "Lead saved successfully", variant: "success" })
      }
    } catch {
      addToast({ title: "Failed to save lead", variant: "error" })
    }
  }

  const handleGenerateOutreach = async () => {
    setGenerating(true)
    try {
      const leadId = await ensureLead()
      if (!leadId) {
        setGenerating(false)
        return
      }

      const res = await fetch("/api/outreach/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, tone: "professional" }),
      })
      if (res.ok) {
        addToast({ title: "Outreach draft generated", variant: "success" })
        router.push("/outreach")
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to generate outreach", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to generate outreach", variant: "error" })
    } finally {
      setGenerating(false)
    }
  }

  const handleAnalyzeWebsite = async () => {
    if (!business) return
    setAnalyzing(true)
    try {
      const res = await fetch("/api/websites/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Website analysis failed", variant: "error" })
        return
      }
      setAnalysis(data.analysis)
      addToast({ title: "Website analyzed", variant: "success" })
    } catch {
      addToast({ title: "Website analysis failed", variant: "error" })
    } finally {
      setAnalyzing(false)
    }
  }

  const handleQualify = async () => {
    if (!savedLeadId || !business) {
      addToast({ title: "Save this business as a lead first", variant: "default" })
      return
    }
    setAiBusy(true)
    try {
      const res = await fetch(`/api/leads/${savedLeadId}/qualify`, { method: "POST" })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Qualification failed", variant: "error" })
        return
      }
      setQualification(data.qualification)
      addToast({ title: `Qualification: ${data.qualification.verdict}`, variant: "success" })
    } catch {
      addToast({ title: "Qualification failed", variant: "error" })
    } finally {
      setAiBusy(false)
    }
  }

  const handleProposal = async () => {
    if (!savedLeadId || !business) {
      addToast({ title: "Save this business as a lead first", variant: "default" })
      return
    }
    setAiBusy(true)
    try {
      const res = await fetch("/api/outreach/proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: savedLeadId }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Proposal generation failed", variant: "error" })
        return
      }
      addToast({ title: `Proposal draft created (${data.source})`, variant: "success" })
      router.push("/outreach")
    } catch {
      addToast({ title: "Proposal generation failed", variant: "error" })
    } finally {
      setAiBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="text-center py-20">
        <p className="text-red-600" role="alert">
          {loadError} Reload the page to try again.
        </p>
        <Button variant="outline" onClick={() => router.refresh()} className="mt-4">
          Retry
        </Button>
      </div>
    )
  }

  if (!business) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500">Business not found</p>
        <Button variant="outline" onClick={() => router.back()} className="mt-4">
          Go Back
        </Button>
      </div>
    )
  }

  const opp = business.opportunity
  const scoreColor = opp && opp.score >= 90 ? "text-red-600 bg-red-50" :
    opp && opp.score >= 80 ? "text-orange-600 bg-orange-50" :
    opp && opp.score >= 65 ? "text-yellow-600 bg-yellow-50" :
    "text-blue-600 bg-blue-50"

  const priorityColor = opp?.priority === "HOT" ? "bg-red-500 text-white" :
    opp?.priority === "HIGH" ? "bg-orange-500 text-white" :
    opp?.priority === "MEDIUM" ? "bg-yellow-500 text-white" :
    "bg-gray-500 text-white"

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" onClick={() => router.back()}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{business.name}</h1>
            {business.category && <Badge variant="secondary">{business.category.name}</Badge>}
            {opp && <Badge className={priorityColor}>{opp.priority}</Badge>}
          </div>
          <div className="flex items-center gap-4 text-sm text-gray-500 mt-1">
            {business.city && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {business.city}{business.region ? `, ${business.region}` : ""}
              </span>
            )}
            {business.rating && (
              <span className="flex items-center gap-1">
                <Star className="h-3 w-3" />
                {business.rating} ({business.reviewCount} reviews)
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleSaveLead}>
            <BookmarkPlus className="mr-2 h-4 w-4" />
            Save Lead
          </Button>
          <Button onClick={handleGenerateOutreach} disabled={generating}>
            <Send className="mr-2 h-4 w-4" />
            {generating ? "Generating..." : "Generate Outreach"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {opp && (
            <Card>
              <CardHeader>
                <CardTitle>Opportunity Analysis</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-6 mb-6">
                  <div className={`flex h-20 w-20 items-center justify-center rounded-xl text-2xl font-bold ${scoreColor}`}>
                    {opp.score}
                  </div>
                  <div className="flex-1">
                    {opp.recommendedService && (
                      <div className="mb-2">
                        <span className="text-sm text-gray-500">Recommended Service:</span>
                        <p className="font-medium text-blue-600">{opp.recommendedService}</p>
                      </div>
                    )}
                    {opp.suggestedPitch && (
                      <p className="text-sm text-gray-600 italic">&ldquo;{opp.suggestedPitch}&rdquo;</p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="font-medium text-gray-900 flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-yellow-500" />
                    Evidence
                  </h4>
                  <div className="space-y-2">
                    {opp.evidence.map((e, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        <CheckCircle className="h-4 w-4 text-green-500 mt-0.5 flex-shrink-0" />
                        <span>{e}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {opp.reasoning.length > 0 && (
                  <div className="mt-4 space-y-3">
                    <h4 className="font-medium text-gray-900 flex items-center gap-2">
                      <Target className="h-4 w-4 text-blue-500" />
                      Why This Lead
                    </h4>
                    <div className="space-y-2">
                      {opp.reasoning.map((r, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          <TrendingUp className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                          <span>{r}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {opp && (
            <Card>
              <CardHeader>
                <CardTitle>Score Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { label: "Service Relevance", value: opp.breakdown.serviceRelevance, max: 30 },
                  { label: "Business Need", value: opp.breakdown.businessNeedSignals, max: 20 },
                  { label: "Contactability", value: opp.breakdown.contactability, max: 15 },
                  { label: "Business Quality", value: opp.breakdown.businessQuality, max: 10 },
                  { label: "Location Fit", value: opp.breakdown.locationFit, max: 10 },
                  { label: "Website Signals", value: opp.breakdown.websiteSignals, max: 10 },
                  { label: "Data Freshness", value: opp.breakdown.dataFreshness, max: 5 },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-3">
                    <span className="w-36 text-sm text-gray-600">{item.label}</span>
                    <div className="flex-1">
                      <div className="h-2 w-full rounded-full bg-gray-100">
                        <div
                          className="h-2 rounded-full bg-blue-500"
                          style={{ width: `${(item.value / item.max) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="w-12 text-right text-sm font-medium">
                      {item.value}/{item.max}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Contact Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {business.website && (
                <a
                  href={business.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                >
                  <Globe className="h-4 w-4" />
                  {business.website}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {business.phone && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Phone className="h-4 w-4" />
                  {business.phone}
                </div>
              )}
              {business.email && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Mail className="h-4 w-4" />
                  {business.email}
                </div>
              )}
              {business.address && (
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <MapPin className="h-4 w-4" />
                  {business.address}
                </div>
              )}
              {!business.website && !business.phone && !business.email && (
                <div className="flex items-center gap-2 text-sm text-yellow-600">
                  <AlertTriangle className="h-4 w-4" />
                  No contact information available
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>AI Assistance</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={handleQualify} disabled={aiBusy}>
                  Qualify lead
                </Button>
                <Button variant="outline" onClick={handleProposal} disabled={aiBusy}>
                  Generate proposal
                </Button>
              </div>
              {qualification && (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">
                    {qualification.verdict} · {Math.round(qualification.confidence * 100)}% confidence
                    <span className="ml-2 text-xs text-gray-500">({qualification.source})</span>
                  </p>
                  <ul className="mt-2 list-inside list-disc space-y-1 text-gray-600">
                    {qualification.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {business.website && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Website Analysis</CardTitle>
                <Button variant="outline" size="sm" onClick={handleAnalyzeWebsite} disabled={analyzing}>
                  {analyzing ? "Analyzing..." : "Analyze website"}
                </Button>
              </CardHeader>
              <CardContent>
                {analysis ? (
                  <div className="space-y-3 text-sm">
                    <p>
                      <span className="font-medium">Signals score:</span> {analysis.score}/100
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-gray-600">
                      {analysis.opportunities.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">
                    Scan the business website for technical and content improvement opportunities.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Add notes about this lead..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Map</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex h-48 items-center justify-center rounded-lg bg-gray-50">
                <div className="text-center">
                  <MapPin className="mx-auto h-8 w-8 text-gray-300" />
                  <p className="mt-1 text-xs text-gray-400">Map integration</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
