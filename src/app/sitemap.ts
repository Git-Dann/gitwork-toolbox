import type { MetadataRoute } from "next";
import { designApps, resources, starters, tools } from "@/lib/data";
import { siteUrl } from "@/lib/share";

/**
 * Every public page, so a crawler finds the detail pages rather than only the four index
 * pages that link a paginated slice of them.
 *
 * Two deliberate absences. /admin is the portal. And /experiments is an easter egg whose
 * only route in is the footer copyright year — putting it in a sitemap would hand it to
 * everyone and the point of it is that you find it.
 *
 * The data imports are the public exports, so a withheld entry cannot reach here.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const at = (value?: string) => (value ? new Date(value) : now);

  const index: MetadataRoute.Sitemap = (
    [
      { url: siteUrl, changeFrequency: "daily", priority: 1 },
      { url: `${siteUrl}/tools`, changeFrequency: "daily", priority: 0.9 },
      { url: `${siteUrl}/starters`, changeFrequency: "daily", priority: 0.9 },
      { url: `${siteUrl}/resources`, changeFrequency: "weekly", priority: 0.7 },
      { url: `${siteUrl}/design-md`, changeFrequency: "weekly", priority: 0.7 },
      { url: `${siteUrl}/collections`, changeFrequency: "weekly", priority: 0.6 },
      { url: `${siteUrl}/new`, changeFrequency: "daily", priority: 0.6 },
      { url: `${siteUrl}/mcp`, changeFrequency: "monthly", priority: 0.5 },
    ] as const
  ).map((entry) => ({ ...entry, lastModified: now }));

  return [
    ...index,
    ...tools.map((tool) => ({
      url: `${siteUrl}/tools/${tool.slug}`,
      lastModified: at(tool.addedAt),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...starters.map((starter) => ({
      url: `${siteUrl}/starters/${starter.slug}`,
      lastModified: at(starter.addedAt),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...resources.map((resource) => ({
      url: `${siteUrl}/resources/${resource.slug}`,
      lastModified: at(resource.addedAt),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    ...designApps.map((app) => ({
      url: `${siteUrl}/design-md/${app.slug}`,
      lastModified: now,
      changeFrequency: "yearly" as const,
      priority: 0.5,
    })),
  ];
}
