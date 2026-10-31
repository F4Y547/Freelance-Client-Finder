export const APP_NAME = 'ClientFinder'
export const APP_DESCRIPTION = 'AI-powered client discovery and outreach platform for freelancers'

export const SKILL_CATEGORIES = [
  'Development',
  'Design',
  'Marketing',
  'Media',
  'Writing',
  'Business',
] as const

export const SERVICE_CATEGORIES = [
  'Website Development',
  'Web Design',
  'SEO',
  'Social Media Marketing',
  'Content Writing',
  'Photography',
  'Video Production',
  'Graphic Design',
  'Branding',
  'App Development',
  'Software Development',
  'Consulting',
] as const

export const BUSINESS_CATEGORIES = [
  'Restaurant',
  'Hotel',
  'Retail',
  'Healthcare',
  'Education',
  'Real Estate',
  'Legal',
  'Finance',
  'Automotive',
  'Fitness',
  'Beauty',
  'Food & Beverage',
  'Technology',
  'Manufacturing',
  'Non-Profit',
] as const

export const OPPORTUNITY_TYPES = [
  'WEBSITE',
  'MARKETING',
  'DESIGN',
  'MEDIA',
  'TECHNOLOGY',
] as const

export const LEAD_STATUSES = [
  'DRAFT',
  'QUALIFIED',
  'CONTACTED',
  'REPLIED',
  'INTERESTED',
  'MEETING',
  'PROPOSAL',
  'WON',
  'LOST',
  'DO_NOT_CONTACT',
] as const

export const CAMPAIGN_STATUSES = [
  'DRAFT',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'ARCHIVED',
] as const

export const OUTREACH_STATUSES = [
  'DRAFT',
  'APPROVED',
  'SENT',
  'DELIVERED',
  'BOUNCED',
  'REPLIED',
  'INTERESTED',
  'MEETING',
  'WON',
  'LOST',
  'UNSUBSCRIBED',
  'DO_NOT_CONTACT',
] as const

export const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'BDT', 'INR', 'CAD', 'AUD', 'SGD',
] as const

export const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Dhaka',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
] as const

export const DAILY_SEND_LIMITS = {
  FREE: 10,
  PRO: 50,
  BUSINESS: 100,
  AGENCY: 200,
} as const
