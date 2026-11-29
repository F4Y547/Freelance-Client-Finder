import type { MetadataRoute } from "next"
import { LANDING_ORIGIN } from "@/lib/site"

/**
 * The landing site is a single page today; Terms and Privacy join it when
 * they ship. URLs are absolute and always point at the apex landing host so
 * crawlers never start on the app host.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  return [
    { url: LANDING_ORIGIN, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${LANDING_ORIGIN}/terms`, lastModified, changeFrequency: "monthly", priority: 0.4 },
    { url: `${LANDING_ORIGIN}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.4 },
    { url: `${LANDING_ORIGIN}/refund`, lastModified, changeFrequency: "monthly", priority: 0.4 },
  ]
}
