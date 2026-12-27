import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/share";

/**
 * The site is now meant to be found — by search engines and by the assistants that read
 * for people. It was deliberately closed before, because it carries candid verdicts on
 * other people's products; opening it was a decision, and the writing was reworked first
 * so that every judgement on this site leads with something a reader can check.
 *
 * Two things stay shut. /admin is the portal, and /api is machinery — except the share
 * card, which is the one endpoint a crawler is supposed to fetch.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/api/og"],
        disallow: ["/admin", "/api/admin", "/api/mcp"],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
