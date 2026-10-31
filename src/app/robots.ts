import type { MetadataRoute } from "next"
import { LANDING_ORIGIN } from "@/lib/site"

/**
 * Served on every host (middleware lets dotted paths through), so the rules
 * are written for the public landing site: index the marketing page, keep the
 * app shell — login, dashboard, APIs — out of the index.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/dashboard",
          "/leads",
          "/campaigns",
          "/outreach",
          "/pipeline",
          "/analytics",
          "/find-clients",
          "/email-accounts",
          "/billing",
          "/admin",
          "/profile",
          "/settings",
        ],
      },
    ],
    sitemap: `${LANDING_ORIGIN}/sitemap.xml`,
    host: LANDING_ORIGIN,
  }
}
