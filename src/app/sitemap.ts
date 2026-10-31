import type { MetadataRoute } from "next"
import { LANDING_ORIGIN } from "@/lib/site"

/**
 * The landing site is a single page today; Terms and Privacy join it when
 * they ship. URLs are absolute and always point at the apex landing host so
 * crawlers never start on the app host.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: LANDING_ORIGIN,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ]
}
