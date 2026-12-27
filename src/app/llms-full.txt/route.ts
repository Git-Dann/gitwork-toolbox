import { counts, designApps, resources, starters, tools } from "@/lib/data";
import { siteUrl } from "@/lib/share";

/**
 * /llms-full.txt — the whole catalogue as plain markdown, for anything that would rather
 * read the rows than make several hundred requests for them.
 *
 * It carries the parts a listing page truncates and a scraper would miss: the real price
 * detail, the licence, and the notes, which are where the awkward facts live. Prompt text
 * is left out — a starter's own page and the MCP server both return it in full, and
 * inlining 307 of them would make this file useless to read.
 */
export const dynamic = "force-static";

const tidy = (value?: string | null) => String(value ?? "").replace(/\s+/g, " ").trim();

const notes = (list?: string[]) =>
  (list ?? []).length ? `\n  Notes: ${(list ?? []).map(tidy).join(" ")}` : "";

export function GET() {
  const body = `# Toolbox by Gitwork — full catalogue

Every public entry, as read and written up by a person. Generated from the same data the
site renders, so it is current as of this build.

For live queries use the MCP server at ${siteUrl}/api/mcp rather than parsing this file.
Ratings are usefulness to a design-and-build studio shipping client work, not general
quality. Pricing is what the vendor's own pricing page served, or an explicit note that it
publishes none.

${counts.tools} tools · ${counts.starters} starters · ${counts.resources} resources · ${designApps.length} DESIGN.md specs

---

## Tools

${tools
  .map(
    (tool) =>
      `### ${tool.name}\n` +
      `  ${siteUrl}/tools/${tool.slug} — ${tool.website}\n` +
      `  ${tidy(tool.what)}\n` +
      `  Category: ${tool.category} · Pricing: ${tool.pricing} · Usefulness: ${tool.usefulness} · Build it yourself? ${tool.buildVerdict}\n` +
      `  Price detail: ${tidy(tool.priceDetail) || "none recorded"}` +
      notes(tool.notes),
  )
  .join("\n\n")}

---

## Starters

${starters
  .map(
    (starter) =>
      `### ${starter.name} (${starter.typeLabel})\n` +
      `  ${siteUrl}/starters/${starter.slug}\n` +
      `  ${tidy(starter.summary)}\n` +
      (starter.tags?.length ? `  Tags: ${starter.tags.join(", ")}\n` : "") +
      `  Full prompt text is on the page above, or via get_starter on the MCP server.`,
  )
  .join("\n\n")}

---

## Resources

${resources
  .map(
    (resource) =>
      `### ${resource.name}\n` +
      `  ${siteUrl}/resources/${resource.slug} — ${resource.link}\n` +
      `  ${tidy(resource.takeaway)}\n` +
      `  Type: ${resource.resourceType} · Cost: ${resource.cost} · Usefulness: ${resource.usefulness}\n` +
      `  What to do with it: ${tidy(resource.whatToDo)}` +
      notes(resource.notes),
  )
  .join("\n\n")}

---

## DESIGN.md specifications

Reverse-engineered design specifications — colour, type, motion and layout — for
well-known applications.

${designApps.map((app) => `- ${app.name}: ${siteUrl}/design-md/${app.slug} — ${tidy(app.summary)}`).join("\n")}
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
