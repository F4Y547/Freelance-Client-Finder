
interface BusinessData {
  id: string
  name: string
  category?: string | null
  website: string | null
  phone: string | null
  email: string | null
  rating: number | null
  reviewCount: number | null
  latitude: number | null
  longitude: number | null
  retrievedAt: Date
  observations?: Array<{
    type: string
    evidence: string
    confidence: number
  }>
}

interface FreelancerProfile {
  skills: Array<{ name: string }>
  services: Array<{ name: string }>
  targetCategories?: string
  location?: { latitude: number; longitude: number; radius: number }
}

interface ScoreBreakdown {
  serviceRelevance: number
  businessNeedSignals: number
  contactability: number
  businessQuality: number
  locationFit: number
  websiteSignals: number
  dataFreshness: number
  total: number
}

interface OpportunityResult {
  score: number
  breakdown: ScoreBreakdown
  priority: "HOT" | "HIGH" | "MEDIUM" | "LOW" | "DISQUALIFIED"
  recommendedService: string | null
  evidence: string[]
  reasoning: string[]
  suggestedPitch: string | null
}

// A small synonym map keeps the scorer domain-agnostic: a designer, SEO
// consultant or photographer is scored by their own services, not by whether
// they happen to be a web developer.
const DOMAIN_TERMS: Record<string, string[]> = {
  web: ["website", "web", "wordpress", "react", "next", "php", "laravel", "shopify", "webflow", "site"],
  design: ["design", "designer", "ui", "ux", "brand", "logo", "figma", "graphic"],
  seo: ["seo", "search", "ranking", "visibility"],
  marketing: ["marketing", "ads", "social", "campaign"],
  media: ["photo", "photography", "video", "media", "film"],
  writing: ["writing", "copy", "content", "copywriting"],
  app: ["app", "mobile", "software", "application"],
}

function termsFor(value: string): Set<string> {
  const terms = new Set<string>()
  for (const raw of value.toLowerCase().split(/[^a-z0-9+#.]+/)) {
    if (!raw || raw.length < 2) continue
    terms.add(raw)
    for (const [domain, aliases] of Object.entries(DOMAIN_TERMS)) {
      if (aliases.some((alias) => raw.includes(alias) || alias.includes(raw))) terms.add(domain)
    }
  }
  return terms
}

function businessTerms(business: BusinessData): Set<string> {
  const terms = termsFor([business.category, business.name].filter(Boolean).join(" "))
  for (const observation of business.observations || []) {
    for (const term of termsFor(observation.type)) terms.add(term)
  }
  return terms
}

function offerTerms(freelancer: FreelancerProfile): string[] {
  const terms = new Set<string>()
  for (const offer of [...freelancer.skills, ...freelancer.services]) {
    for (const term of termsFor(offer.name)) terms.add(term)
  }
  return [...terms]
}

function calculateServiceRelevance(business: BusinessData, freelancer: FreelancerProfile): { score: number; evidence: string[] } {
  let score = 0
  const evidence: string[] = []

  let categories: string[] = []
  try {
    const parsed = freelancer.targetCategories ? JSON.parse(freelancer.targetCategories) : []
    if (Array.isArray(parsed)) {
      categories = parsed.filter((c): c is string => typeof c === "string")
    }
  } catch {
    // A malformed value should not break scoring; fall back to matching nothing.
    categories = []
  }
  const businessText = [business.category, business.name].filter(Boolean).join(" ").toLowerCase()
  const categoryMatch = categories.some(
    (cat) => cat.trim().length > 0 && businessText.includes(cat.trim().toLowerCase())
  )
  if (categoryMatch) {
    score += 15
    evidence.push("Business category matches freelancer targeting preferences")
  }

  const terms = businessTerms(business)
  const overlap = offerTerms(freelancer).filter((term) => terms.has(term))
  if (overlap.length > 0) {
    score += 15
    evidence.push(`Service fit detected: ${overlap.slice(0, 4).join(", ")}`)
  } else if (freelancer.skills.length + freelancer.services.length > 0) {
    score += 5
    evidence.push("General service fit - no direct category overlap")
  }

  return { score: Math.min(score, 30), evidence }
}

/** Website-analysis observations carry a JSON payload with real findings. */
function websiteAnalysis(business: BusinessData): { score: number; opportunities: string[] } {
  let score = 100
  const opportunities: string[] = []
  for (const observation of business.observations || []) {
    if (observation.type !== "WEBSITE_ANALYSIS" || observation.confidence < 0.5) continue
    try {
      const parsed = JSON.parse(observation.evidence) as { score?: number; opportunities?: string[] }
      if (typeof parsed.score === "number") score = Math.min(score, parsed.score)
      if (Array.isArray(parsed.opportunities)) opportunities.push(...parsed.opportunities.slice(0, 4))
    } catch {}
  }
  return { score, opportunities }
}

function calculateNeedSignals(business: BusinessData): { score: number; evidence: string[] } {
  let score = 0
  const evidence: string[] = []

  if (!business.website) {
    score += 8
    evidence.push("No website URL found in source data")
  }

  const observations = business.observations || []
  const hasSeoNeed = observations.some((o) => o.type === "SEO" && o.confidence > 0.5)
  if (hasSeoNeed) {
    score += 6
    evidence.push("SEO improvement signals detected")
  }

  const hasDesignNeed = observations.some((o) => o.type === "DESIGN" && o.confidence > 0.5)
  if (hasDesignNeed) {
    score += 6
    evidence.push("Design improvement signals detected")
  }

  const analysis = websiteAnalysis(business)
  if (analysis.opportunities.length > 0 && analysis.score < 70) {
    score += 6
    evidence.push(`Website analysis found: ${analysis.opportunities[0]}`)
  }

  if (score === 0) {
    score = 5
    evidence.push("Standard business presence - general service opportunity")
  }

  return { score: Math.min(score, 20), evidence }
}

function calculateContactability(business: BusinessData): { score: number; evidence: string[] } {
  let score = 0
  const evidence: string[] = []

  if (business.email) {
    score += 7
    evidence.push("Business email available")
  }
  if (business.phone) {
    score += 5
    evidence.push("Business phone available")
  }
  if (business.website) {
    score += 3
    evidence.push("Website available for contact form or About page")
  }

  return { score: Math.min(score, 15), evidence }
}

function calculateBusinessQuality(business: BusinessData): { score: number; evidence: string[] } {
  let score = 0
  const evidence: string[] = []

  if (business.rating && business.rating >= 4.0) {
    score += 5
    evidence.push(`Good rating: ${business.rating}/5`)
  } else if (business.rating && business.rating >= 3.0) {
    score += 3
    evidence.push(`Average rating: ${business.rating}/5`)
  }

  if (business.reviewCount && business.reviewCount >= 10) {
    score += 5
    evidence.push(`${business.reviewCount} reviews - established business`)
  } else if (business.reviewCount && business.reviewCount >= 5) {
    score += 3
    evidence.push(`${business.reviewCount} reviews`)
  }

  if (score === 0) {
    score = 3
    evidence.push("Business presence verified")
  }

  return { score: Math.min(score, 10), evidence }
}

function calculateLocationFit(
  business: BusinessData,
  freelancer: FreelancerProfile
): { score: number; evidence: string[] } {
  const evidence: string[] = []

  // Check for null explicitly: latitude/longitude of exactly 0 (equator /
  // prime meridian) is valid data and must not be treated as missing.
  if (!freelancer.location || business.latitude == null || business.longitude == null) {
    return { score: 5, evidence: ["Location data incomplete - assuming compatible"] }
  }

  const R = 6371
  const dLat = ((business.latitude - freelancer.location.latitude) * Math.PI) / 180
  const dLon = ((business.longitude - freelancer.location.longitude) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((freelancer.location.latitude * Math.PI) / 180) *
      Math.cos((business.latitude * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  const distance = R * c

  if (distance <= freelancer.location.radius) {
    const score = distance <= freelancer.location.radius * 0.5 ? 10 : 7
    evidence.push(`Within target area: ${distance.toFixed(1)}km`)
    return { score, evidence }
  }

  return { score: 2, evidence: [`Outside target area: ${distance.toFixed(1)}km`] }
}

function calculateWebsiteSignals(business: BusinessData): { score: number; evidence: string[] } {
  let score = 0
  const evidence: string[] = []

  if (!business.website) {
    score += 5
    evidence.push("No website - major opportunity")
  } else {
    score += 3
    evidence.push("Website exists - improvement opportunity possible")
  }

  const observations = business.observations || []
  const techIssues = observations.filter((o) => o.type === "TECHNICAL" && o.confidence > 0.6)
  const analysis = websiteAnalysis(business)
  if (techIssues.length > 0 || (analysis.opportunities.length > 0 && analysis.score < 70)) {
    score += 5
    evidence.push(
      techIssues.length > 0
        ? `${techIssues.length} technical issues detected`
        : "Website analysis detected improvement opportunities"
    )
  } else {
    score += 2
  }

  return { score: Math.min(score, 10), evidence }
}

function calculateDataFreshness(retrievedAt: Date): { score: number; evidence: string[] } {
  const now = new Date()
  const daysSince = Math.floor((now.getTime() - retrievedAt.getTime()) / (1000 * 60 * 60 * 24))
  const evidence: string[] = []

  if (daysSince <= 7) {
    evidence.push(`Data retrieved ${daysSince} days ago - fresh`)
    return { score: 5, evidence }
  } else if (daysSince <= 30) {
    evidence.push(`Data retrieved ${daysSince} days ago - recent`)
    return { score: 3, evidence }
  }

  evidence.push(`Data retrieved ${daysSince} days ago - may need refresh`)
  return { score: 1, evidence }
}

function getPriority(score: number): "HOT" | "HIGH" | "MEDIUM" | "LOW" | "DISQUALIFIED" {
  if (score >= 90) return "HOT"
  if (score >= 80) return "HIGH"
  if (score >= 65) return "MEDIUM"
  if (score >= 50) return "LOW"
  return "DISQUALIFIED"
}

function getRecommendedService(
  business: BusinessData,
  freelancer: FreelancerProfile
): string | null {
  if (freelancer.services.length === 0) return null

  // Recommend the service that best fits the observed business, using the
  // same domain terms as relevance scoring. A user is never recommended a
  // service they did not offer.
  const terms = businessTerms(business)
  const ranked = freelancer.services
    .map((service) => ({
      name: service.name,
      matches: termsFor(service.name).size > 0
        ? [...termsFor(service.name)].filter((term) => terms.has(term)).length
        : 0,
    }))
    .sort((a, b) => b.matches - a.matches)
  return ranked[0].name
}

function generateSuggestedPitch(
  business: BusinessData,
  recommendedService: string | null
): string | null {
  if (!recommendedService) return null

  const name = business.name
  if (recommendedService.includes("Website")) {
    return `Professional ${recommendedService.toLowerCase()} for ${name} - mobile-friendly, fast, and designed to convert visitors into customers.`
  }
  if (recommendedService.includes("SEO")) {
    return `Help ${name} rank higher in local search results and attract more customers through ${recommendedService.toLowerCase()}.`
  }
  if (recommendedService.includes("Design")) {
    return `Modern, professional ${recommendedService.toLowerCase()} for ${name} that strengthens brand identity.`
  }
  return `Professional ${recommendedService.toLowerCase()} services for ${name}.`
}

export function calculateOpportunityScore(
  business: BusinessData,
  freelancer: FreelancerProfile
): OpportunityResult {
  const serviceRev = calculateServiceRelevance(business, freelancer)
  const needSignals = calculateNeedSignals(business)
  const contactability = calculateContactability(business)
  const businessQuality = calculateBusinessQuality(business)
  const locationFit = calculateLocationFit(business, freelancer)
  const websiteSignals = calculateWebsiteSignals(business)
  const dataFreshness = calculateDataFreshness(business.retrievedAt)

  const breakdown: ScoreBreakdown = {
    serviceRelevance: serviceRev.score,
    businessNeedSignals: needSignals.score,
    contactability: contactability.score,
    businessQuality: businessQuality.score,
    locationFit: locationFit.score,
    websiteSignals: websiteSignals.score,
    dataFreshness: dataFreshness.score,
    total:
      serviceRev.score +
      needSignals.score +
      contactability.score +
      businessQuality.score +
      locationFit.score +
      websiteSignals.score +
      dataFreshness.score,
  }

  const allEvidence = [
    ...serviceRev.evidence,
    ...needSignals.evidence,
    ...contactability.evidence,
    ...businessQuality.evidence,
    ...locationFit.evidence,
    ...websiteSignals.evidence,
    ...dataFreshness.evidence,
  ]

  const recommendedService = getRecommendedService(business, freelancer)
  const suggestedPitch = generateSuggestedPitch(business, recommendedService)

  const reasoning: string[] = []
  if (breakdown.serviceRelevance >= 20) reasoning.push("Strong service-business match")
  if (breakdown.businessNeedSignals >= 12) reasoning.push("Clear need signals detected")
  if (breakdown.contactability >= 10) reasoning.push("Easy to reach")
  if (breakdown.websiteSignals >= 7) reasoning.push("Website improvement opportunity")

  return {
    score: breakdown.total,
    breakdown,
    priority: getPriority(breakdown.total),
    recommendedService,
    evidence: allEvidence,
    reasoning,
    suggestedPitch,
  }
}
