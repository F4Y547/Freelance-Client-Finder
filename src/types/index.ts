export interface User {
  id: string
  email: string
  name: string | null
  image: string | null
  role: 'USER' | 'ADMIN'
}

export interface FreelancerProfile {
  id: string
  userId: string
  displayName: string | null
  bio: string | null
  headline: string | null
  country: string | null
  timezone: string | null
  language: string | null
  profilePhoto: string | null
  yearsOfExperience: number | null
  primaryProfession: string | null
  hourlyRate: number | null
  currency: string | null
  minProjectValue: number | null
  preferredProjectValue: number | null
  availability: string | null
  preferredDuration: string | null
  preferredCompanySize: string | null
  preferredIndustries: string
  profileCompleteness: number
}

export interface Skill {
  id: string
  name: string
  category: string
  synonyms: string[]
}

export interface Service {
  id: string
  name: string
  description: string | null
  category: string
}

export interface Business {
  id: string
  name: string
  category: BusinessCategory | null
  address: string | null
  city: string | null
  region: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
  phone: string | null
  website: string | null
  email: string | null
  businessStatus: string | null
  rating: number | null
  reviewCount: number | null
  sourceUrl: string | null
  retrievedAt: Date
  observations: BusinessObservation[]
}

export interface BusinessCategory {
  id: string
  name: string
  slug: string
}

export interface BusinessObservation {
  id: string
  type: string
  evidence: string
  source: string
  confidence: number
}

export interface Opportunity {
  id: string
  businessId: string
  type: string
  confidence: number
  evidence: string[]
  reasoning: string[]
  suggestedPitch: string | null
  score: number
  scoreBreakdown: ScoreBreakdown
  priority: 'HOT' | 'HIGH' | 'MEDIUM' | 'LOW' | 'DISQUALIFIED'
  recommendedService: string | null
}

export interface ScoreBreakdown {
  serviceRelevance: number
  businessNeedSignals: number
  contactability: number
  businessQuality: number
  locationFit: number
  websiteSignals: number
  dataFreshness: number
  total: number
}

export interface Lead {
  id: string
  business: Business
  opportunity: Opportunity | null
  campaign: Campaign | null
  status: string
  notes: string | null
  tags: string[]
  outreach: Outreach[]
  createdAt: Date
}

export interface Campaign {
  id: string
  name: string
  service: Service | null
  location: string
  radius: number
  categories: string[]
  opportunityThreshold: number
  outreachLanguage: string
  status: string
  createdAt: Date
}

export interface Outreach {
  id: string
  subject: string
  body: string
  status: string
  sentAt: Date | null
  repliedAt: Date | null
}

export interface EmailAccount {
  id: string
  provider: string
  email: string
  isActive: boolean
}

export interface EmailTemplate {
  id: string
  name: string
  subject: string
  body: string
  type: string
}

export interface DashboardStats {
  totalLeads: number
  hotLeads: number
  contacted: number
  replies: number
  meetings: number
  won: number
  newOpportunities: number
}

export interface PipelineStage {
  name: string
  leads: Lead[]
  count: number
}

export interface AnalyticsOverview {
  leadsFound: number
  leadsQualified: number
  leadsContacted: number
  replies: number
  interested: number
  meetings: number
  proposals: number
  won: number
  lost: number
  contactToReplyRate: number
  replyToMeetingRate: number
  meetingToWonRate: number
  totalRevenue: number
}

export interface SearchResult {
  businesses: Business[]
  total: number
  page: number
  pageSize: number
}

export interface SearchFilters {
  location: string
  radius: number
  categories: string[]
  minScore: number
  hasWebsite: boolean | null
  hasContact: boolean | null
  service: string
  sortBy: 'score' | 'distance' | 'newest'
}
