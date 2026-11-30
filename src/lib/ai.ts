import dns from "node:dns/promises"
import net from "node:net"
import { z } from "zod"
import { isPrivateAddress } from "./net"

interface OutreachInput {
  businessName: string
  businessCategory: string | null
  businessCity: string | null
  businessWebsite: string | null
  recommendedService: string
  freelancerName: string
  freelancerHeadline: string | null
  freelancerSkills: string[]
  freelancerPortfolioUrl: string | null
  evidence: string[]
  suggestedPitch: string | null
  tone?: "professional" | "friendly" | "casual"
  language?: string
}

interface GeneratedOutreach {
  subject: string
  body: string
  claims: string[]
  language: string
  source: "template" | "ai"
}

const OUTREACH_TEMPLATES = {
  noWebsite: {
    subject: "Help {business_name} get online with a professional website",
    body: `Hi there,

I came across {business_name} and noticed you don't currently have a website. In today's digital world, having a professional online presence is essential for attracting new customers.

I'm {freelancer_name}, a {freelancer_headline} specializing in {service}. I've helped businesses like {business_name} establish their online presence with {specific_benefit}.

{portfolio_line}

I'd love to discuss how I can help {business_name} get online. Would you be open to a quick 15-minute call this week?

Best regards,
{freelancer_name}`,
  },
  websiteRedesign: {
    subject: "Fresh ideas for {business_name}'s website",
    body: `Hi there,

I was looking at {business_name}'s website and had some ideas that could help improve your online presence and convert more visitors into customers.

I'm {freelancer_name}, a {freelancer_headline} with experience in {service}. I noticed a few opportunities where {specific_benefit}.

{portfolio_line}

Would you be interested in a free website review? I can share some specific suggestions for {business_name}.

Best regards,
{freelancer_name}`,
  },
  seo: {
    subject: "Help {business_name} rank higher in local search",
    body: `Hi there,

I noticed {business_name} could improve its visibility in local search results. When customers search for {business_category} in {city}, you want to appear at the top.

I'm {freelancer_name}, a {freelancer_headline} specializing in {service}. I can help {business_name} {specific_benefit}.

{portfolio_line}

I'd be happy to share a free SEO audit for {business_name}. Would that be useful?

Best regards,
{freelancer_name}`,
  },
  general: {
    subject: "Professional {service} for {business_name}",
    body: `Hi there,

I'm {freelancer_name}, a {freelancer_headline} specializing in {service}. I came across {business_name} and believe I can help you {specific_benefit}.

{portfolio_line}

I'd love to learn more about your needs and discuss how I can help {business_name} grow.

Would you be open to a brief conversation?

Best regards,
{freelancer_name}`,
  },
}

function getTemplate(service: string): keyof typeof OUTREACH_TEMPLATES {
  const s = service.toLowerCase()
  if (s.includes("website") && !s.includes("redesign")) return "noWebsite"
  if (s.includes("redesign")) return "websiteRedesign"
  if (s.includes("seo")) return "seo"
  return "general"
}

function interpolate(template: string, vars: Record<string, string>): string {
  let result = template
  for (const [key, value] of Object.entries(vars)) {
    // Callback replacer: a literal "$&" or "$1" inside the value must not be
    // interpreted as a replacement pattern by String.replace.
    result = result.replace(new RegExp(`\\{${key}\\}`, "g"), () => value)
  }
  return result
}

function getSpecificBenefit(service: string): string {
  const s = service.toLowerCase()
  if (s.includes("wordpress")) return "custom WordPress solutions that are fast, secure, and easy to manage"
  if (s.includes("react") || s.includes("next.js")) return "modern, performant web applications"
  if (s.includes("website")) return "professional websites that drive results"
  if (s.includes("seo")) return "improved search rankings and increased organic traffic"
  if (s.includes("design")) return "professional designs that strengthen your brand"
  if (s.includes("social media")) return "engaging social media strategies that grow your audience"
  if (s.includes("photography")) return "professional photography that showcases your business"
  if (s.includes("video")) return "compelling video content that tells your story"
  return "professional services tailored to your needs"
}

const AI_MAX_COMPLETION_TOKENS = 1_200
const AI_DEFAULT_TIMEOUT_MS = 45_000

function aiRequestTimeoutMs(): number {
  const raw = Number(process.env.AI_TIMEOUT_MS)
  return Number.isFinite(raw) && raw >= 1_000 && raw <= 300_000 ? raw : AI_DEFAULT_TIMEOUT_MS
}

type AiProviderName = "deepseek" | "openai" | "custom"

interface AiProviderConfig {
  provider: AiProviderName
  endpoint: string
  apiKey: string
  model: string
}

function resolveAiProvider(): AiProviderConfig | null {
  const requested = (process.env.AI_PROVIDER || "").trim().toLowerCase()
  if (requested === "off" || requested === "template" || requested === "none") return null

  let provider: AiProviderName
  if (requested === "deepseek" || requested === "openai" || requested === "custom") {
    provider = requested
  } else if (requested) {
    return null
  } else if (process.env.DEEPSEEK_API_KEY) {
    provider = "deepseek"
  } else if (process.env.OPENAI_API_KEY || process.env.AI_API_KEY) {
    provider = "openai"
  } else {
    return null
  }

  const baseUrl = (
    provider === "deepseek"
      ? "https://api.deepseek.com"
      : provider === "openai"
        ? "https://api.openai.com/v1"
        : process.env.AI_BASE_URL || ""
  ).replace(/\/+$/, "")

  const apiKey = (
    provider === "deepseek"
      ? process.env.DEEPSEEK_API_KEY || process.env.AI_API_KEY
      : provider === "openai"
        ? process.env.OPENAI_API_KEY || process.env.AI_API_KEY
        : process.env.AI_API_KEY || process.env.OPENAI_API_KEY
  )?.trim() || ""

  const model =
    (process.env.AI_MODEL || "").trim() ||
    (provider === "deepseek" ? "deepseek-flash" : provider === "openai" ? "gpt-4o-mini" : "")

  // The base URL comes from server config (trusted operator input, like DATABASE_URL),
  // so unlike user-submitted website URLs this only needs an http(s) scheme check —
  // a custom provider may legitimately be a local Ollama or LAN OpenAI-compatible server.
  if (!/^https?:\/\//i.test(baseUrl) || !apiKey || !model) return null

  return { provider, endpoint: `${baseUrl}/chat/completions`, apiKey, model }
}

const LLM_REPLY_SCHEMA = z.object({
  subject: z.string().min(1).max(150),
  body: z.string().min(40).max(5000),
  claims: z.array(z.string().min(1).max(300)).min(1).max(8).optional(),
})

function buildSystemPrompt(): string {
  return [
    "You write short, honest cold-outreach emails FROM a freelancer TO a local business owner.",
    "The reader of the email is the business, never the freelancer. Never write as the business.",
    'Reply with ONLY one JSON object: {"subject": string, "body": string, "claims": string[]}.',
    "No markdown, no code fences, no commentary before or after the JSON.",
    'subject: at most 120 characters, plain text, no quotes or brackets.',
    "body: a plain-text email of 80-180 words that names the business, states the recommended service,",
    "asks one clear question, and ends with exactly \"Best regards,\" on its own line followed by the freelancer's name.",
    "Prose paragraphs only: no asterisks, no bullet or numbered lists, no [bracketed] placeholders.",
    "Never invent facts that were not provided (no fake statistics, awards, client names, or case studies).",
    "Numbers, ratings, review counts and percentages are allowed only when they appear verbatim in the provided facts.",
    "Never use {braces} or placeholder tokens in subject or body.",
    "claims is required: 2 to 5 short factual reasons behind the message, each drawn only from the provided facts.",
  ].join(" ")
}

function buildUserPrompt(input: OutreachInput): string {
  const language = input.language || "english"
  return JSON.stringify({
    business: {
      name: input.businessName,
      category: input.businessCategory,
      city: input.businessCity,
      website: input.businessWebsite,
    },
    recommendedService: input.recommendedService,
    freelancer: {
      name: input.freelancerName,
      headline: input.freelancerHeadline,
      skills: input.freelancerSkills,
      portfolioUrl: input.freelancerPortfolioUrl,
    },
    evidence: input.evidence,
    suggestedPitch: input.suggestedPitch,
    tone: input.tone || "professional",
    language,
    instruction: `Write the outreach email from ${input.freelancerName} to ${input.businessName}, in ${language}.`,
  })
}

// Local/open models occasionally emit markdown emphasis or bracketed
// placeholders despite the prompt; strip them rather than rejecting the reply.
function sanitizeModelText(text: string, freelancerName: string): string {
  return text
    .replace(/\*\*|__|`/g, "")
    .replace(/\[(?:your name|name|freelancer name)\]/gi, freelancerName)
    .trim()
}

function parseModelReply(content: string): z.infer<typeof LLM_REPLY_SCHEMA> | null {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
  let raw: unknown
  try {
    raw = JSON.parse(cleaned)
  } catch {
    return null
  }
  const parsed = LLM_REPLY_SCHEMA.safeParse(raw)
  if (!parsed.success) return null
  return parsed.data
}

async function generateWithProvider(
  config: AiProviderConfig,
  input: OutreachInput,
  fallbackClaims: string[]
): Promise<GeneratedOutreach | null> {
  try {
    const response = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: buildUserPrompt(input) },
        ],
        temperature: 0.7,
        max_tokens: AI_MAX_COMPLETION_TOKENS,
        response_format: { type: "json_object" },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(aiRequestTimeoutMs()),
    })
    if (!response.ok) return null

    const payload = JSON.parse(await readCappedBody(response))
    const content = payload?.choices?.[0]?.message?.content
    if (typeof content !== "string") return null

    const reply = parseModelReply(content)
    if (!reply) return null

    const subject = sanitizeModelText(reply.subject.replace(/^subject:\s*/i, ""), input.freelancerName)
    const body = sanitizeModelText(reply.body, input.freelancerName)
    if (!subject || !body) return null
    if (/\{[a-z_]+\}/i.test(subject) || /\{[a-z_]+\}/i.test(body)) return null

    return {
      subject,
      body,
      claims: reply.claims?.map((claim) => claim.trim()).filter(Boolean).length
        ? reply.claims.map((claim) => claim.trim()).filter(Boolean)
        : fallbackClaims,
      language: input.language || "english",
      source: "ai",
    }
  } catch {
    return null
  }
}

export async function generateOutreach(input: OutreachInput): Promise<GeneratedOutreach> {
  const templateKey = getTemplate(input.recommendedService)
  const template = OUTREACH_TEMPLATES[templateKey]

  const vars = {
    business_name: input.businessName,
    business_category: input.businessCategory || "business",
    city: input.businessCity || "your area",
    service: input.recommendedService,
    freelancer_name: input.freelancerName,
    freelancer_headline: input.freelancerHeadline || "freelance professional",
    specific_benefit: getSpecificBenefit(input.recommendedService),
    portfolio_line: input.freelancerPortfolioUrl
      ? `You can see my work at ${input.freelancerPortfolioUrl}`
      : "",
  }

  const subject = interpolate(template.subject, vars)
  const body = interpolate(template.body, vars)

  const claims = [
    `Service offered: ${input.recommendedService}`,
    `Business observed: ${input.businessName}`,
    ...input.evidence.slice(0, 3).map((e) => `Evidence: ${e}`),
  ]

  const fallback: GeneratedOutreach = {
    subject: subject.trim(),
    body: body.trim(),
    claims,
    language: input.language || "english",
    source: "template",
  }

  const config = resolveAiProvider()
  if (!config) return fallback

  const generated = await generateWithProvider(config, input, claims)
  if (!generated) {
    console.warn("[ai] outreach generation fell back to the template")
    return fallback
  }
  return generated
}

export interface WebsiteAnalysis {
  hasHttps: boolean
  hasMobileResponsive: boolean
  hasContactInfo: boolean
  hasBooking: boolean
  hasEcommerce: boolean
  hasSocialLinks: boolean
  title: string | null
  description: string | null
  opportunities: string[]
  score: number
}

const MAX_ANALYSIS_BYTES = 1_000_000
const MAX_REDIRECTS = 3
const REQUEST_TIMEOUT_MS = 10_000

export class UnsafeUrlError extends Error {}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new UnsafeUrlError("Invalid URL")
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http and https URLs can be analyzed")
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "")
  if (!hostname || isPrivateAddress(hostname)) {
    throw new UnsafeUrlError("Refusing to analyze a private or local address")
  }

  // Literal IPs (including IPv4-mapped IPv6) were checked above and need no
  // DNS round-trip; the shared helper unwraps ::ffff:a.b.c.d before matching.
  if (net.isIP(hostname)) return url

  const addresses = await dns.lookup(hostname, { all: true })
  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new UnsafeUrlError("Refusing to analyze a private or local address")
  }

  return url
}

async function readCappedBody(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "0")
  if (declared > MAX_ANALYSIS_BYTES) return ""

  const body = response.body
  if (!body) return ""

  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  while (total < MAX_ANALYSIS_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      total += value.byteLength
    }
  }
  await reader.cancel().catch(() => {})

  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))))
}

export async function analyzeWebsite(rawUrl: string): Promise<WebsiteAnalysis> {
  try {
    let current = await assertPublicUrl(rawUrl)

    let response: Response | null = null
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(current.toString(), {
        method: "GET",
        headers: { "User-Agent": "ClientFinder/1.0" },
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })

      const isRedirect = response.status >= 300 && response.status < 400
      const location = response.headers.get("location")
      if (!isRedirect || !location) break

      current = await assertPublicUrl(new URL(location, current).toString())
    }

    if (!response) throw new UnsafeUrlError("No response")

    const html = await readCappedBody(response)
    const lowerHtml = html.toLowerCase()

    const hasHttps = current.protocol === "https:"
    const hasMobileViewport = lowerHtml.includes('viewport')
    const hasContactInfo = lowerHtml.includes("contact") || lowerHtml.includes("email") || lowerHtml.includes("phone")
    const hasBooking = lowerHtml.includes("book") || lowerHtml.includes("reservation") || lowerHtml.includes("appointment")
    const hasEcommerce = lowerHtml.includes("cart") || lowerHtml.includes("shop") || lowerHtml.includes("buy")
    const hasSocialLinks = lowerHtml.includes("facebook") || lowerHtml.includes("instagram") || lowerHtml.includes("twitter")

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
    const title = titleMatch ? titleMatch[1].trim() : null

    const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)
    const description = descMatch ? descMatch[1].trim() : null

    const opportunities: string[] = []
    let score = 50

    if (!hasHttps) {
      opportunities.push("No HTTPS - security improvement needed")
      score -= 10
    }
    if (!hasMobileViewport) {
      opportunities.push("No mobile viewport - not mobile responsive")
      score -= 15
    }
    if (!hasContactInfo) {
      opportunities.push("No visible contact information")
      score -= 10
    }
    if (!hasBooking) {
      opportunities.push("No online booking system")
      score += 5
    }
    if (!hasEcommerce) {
      opportunities.push("No e-commerce functionality")
    }
    if (!hasSocialLinks) {
      opportunities.push("No social media links")
      score -= 5
    }
    if (!title) {
      opportunities.push("Missing page title")
      score -= 5
    }
    if (!description) {
      opportunities.push("Missing meta description")
      score -= 5
    }

    return {
      hasHttps,
      hasMobileResponsive: hasMobileViewport,
      hasContactInfo,
      hasBooking,
      hasEcommerce,
      hasSocialLinks,
      title,
      description,
      opportunities,
      score: Math.max(0, Math.min(100, score)),
    }
  } catch {
    return {
      hasHttps: false,
      hasMobileResponsive: false,
      hasContactInfo: false,
      hasBooking: false,
      hasEcommerce: false,
      hasSocialLinks: false,
      title: null,
      description: null,
      opportunities: ["Website could not be analyzed"],
      score: 0,
    }
  }
}

export async function extractSkillsFromText(text: string): Promise<string[]> {
  const skillKeywords = [
    "javascript", "typescript", "react", "next.js", "vue", "angular", "node.js",
    "python", "django", "flask", "php", "laravel", "wordpress", "shopify",
    "html", "css", "tailwind", "sass", "figma", "sketch", "adobe xd",
    "photoshop", "illustrator", "premiere", "after effects", "blender",
    "seo", "google ads", "facebook ads", "social media", "content marketing",
    "email marketing", "copywriting", "technical writing",
    "photography", "video editing", "motion graphics", "graphic design",
    "ui design", "ux design", "brand identity", "logo design",
  ]

  const lowerText = text.toLowerCase()
  return skillKeywords.filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(^|[^a-z0-9+#.])${escaped}([^a-z0-9+#]|$)`, "i").test(lowerText)
  })
}

// --- AI-assisted qualification and proposals --------------------------------

export interface LeadQualification {
  verdict: "STRONG_FIT" | "POSSIBLE_FIT" | "LOW_FIT"
  confidence: number
  reasons: string[]
  recommendedService: string | null
  source: "ai" | "rules"
}

const QUALIFICATION_SCHEMA = z.object({
  verdict: z.enum(["STRONG_FIT", "POSSIBLE_FIT", "LOW_FIT"]),
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string().min(1).max(300)).min(1).max(6),
  recommendedService: z.string().max(150).optional(),
})

const PROPOSAL_SCHEMA = z.object({
  title: z.string().min(1).max(150),
  summary: z.string().min(40).max(2000),
  scope: z.array(z.string().min(1).max(300)).min(1).max(8),
  nextSteps: z.array(z.string().min(1).max(300)).min(1).max(6),
})

export interface GeneratedProposal {
  title: string
  summary: string
  scope: string[]
  nextSteps: string[]
  source: "ai" | "template"
}

async function callStructuredAi<T>(
  system: string,
  facts: Record<string, unknown>,
  schema: z.ZodType<T>
): Promise<T | null> {
  const config = resolveAiProvider()
  if (!config) return null
  try {
    const response = await fetch(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(facts) },
        ],
        temperature: 0.3,
        max_tokens: 900,
        response_format: { type: "json_object" },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(aiRequestTimeoutMs()),
    })
    if (!response.ok) return null
    const payload = JSON.parse(await readCappedBody(response))
    const content = payload?.choices?.[0]?.message?.content
    if (typeof content !== "string") return null
    const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    return schema.safeParse(JSON.parse(cleaned)).data ?? null
  } catch {
    return null
  }
}

export async function qualifyLead(input: {
  businessName: string
  category: string | null
  score: number
  evidence: string[]
  services: string[]
  skills: string[]
}): Promise<LeadQualification> {
  const fallback: LeadQualification = {
    verdict: input.score >= 80 ? "STRONG_FIT" : input.score >= 60 ? "POSSIBLE_FIT" : "LOW_FIT",
    confidence: Math.min(0.95, input.score / 100),
    reasons: input.evidence.slice(0, 4),
    recommendedService: input.services[0] ?? null,
    source: "rules",
  }

  const result = await callStructuredAi(
    [
      "You qualify local business prospects for a freelancer.",
      "Reply with ONLY JSON: {verdict, confidence (0-1), reasons: string[], recommendedService}.",
      "Use only the supplied facts. Do not invent needs, budgets, or outcomes.",
      "reasons must be short factual observations from the evidence.",
    ].join(" "),
    input,
    QUALIFICATION_SCHEMA
  )
  if (!result) return fallback
  const allowed = input.services.length > 0 ? input.services : [result.recommendedService ?? ""]
  return {
    verdict: result.verdict,
    confidence: result.confidence,
    reasons: result.reasons,
    recommendedService: allowed.includes(result.recommendedService ?? "")
      ? result.recommendedService ?? null
      : input.services[0] ?? null,
    source: "ai",
  }
}

export async function generateProposal(input: {
  businessName: string
  category: string | null
  city: string | null
  service: string
  freelancerName: string
  freelancerHeadline: string | null
  evidence: string[]
  score: number
}): Promise<GeneratedProposal> {
  const fallback: GeneratedProposal = {
    title: `${input.service} proposal for ${input.businessName}`,
    summary: [
      `Hi ${input.businessName}, I'm ${input.freelancerName}, a ${input.freelancerHeadline || "freelance professional"}.`,
      `I'd like to propose ${input.service.toLowerCase()} based on the public information available about your business.`,
      "This is a template draft: review the facts and personalise it before sending.",
    ].join(" "),
    scope: [`Discovery and scope confirmation for ${input.businessName}`, `Delivery of ${input.service}`],
    nextSteps: ["Reply with a convenient time", "Agree scope and timeline"],
    source: "template",
  }

  const result = await callStructuredAi(
    [
      "Write a concise, honest project proposal FROM a freelancer TO a local business.",
      "Reply with ONLY JSON: {title, summary, scope: string[], nextSteps: string[]}.",
      "Use only the supplied facts. No invented statistics, prices, deadlines or client names.",
      "Keep it under 250 words and avoid placeholders.",
    ].join(" "),
    input,
    PROPOSAL_SCHEMA
  )
  if (!result) return fallback
  return { ...result, source: "ai" }
}
