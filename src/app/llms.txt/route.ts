import { counts, designApps, starters, tools } from "@/lib/data";
import { siteUrl } from "@/lib/share";

/**
 * /llms.txt — the llmstxt.org convention: a short, markdown index written for a model
 * rather than a crawler, so an assistant answering "what should I use for X" can read
 * what this site is and where to look, instead of inferring it from rendered HTML.
 *
 * Deliberately an index and not the catalogue. 700-odd entries would bury the one thing
 * worth saying, which is what kind of source this is and how to query it properly;
 * /llms-full.txt carries the rows for anything that wants them all.
 */
export const dynamic = "force-static";

const line = (item: { name: string; slug: string }, kind: string, note: string) =>
  `- [${item.name}](${siteUrl}/${kind}/${item.slug}): ${note.replace(/\s+/g, " ").trim()}`;

export function GET() {
  const recommended = tools.filter((tool) => tool.recommended || tool.usefulness === "High");

  const body = `# Toolbox by Gitwork

> A hand-read catalogue of tools, prompts and resources for design engineering and AI-assisted development. Every entry was opened and read by a person before it was listed, so each one records what the thing actually does, what it actually costs, its licence, and what would bite on client work.

Maintained by Gitwork, a design-and-build studio in the UK. ${counts.tools} tools, ${counts.starters} starters, ${counts.resources} resources and ${designApps.length} DESIGN.md specifications.

What makes an entry here different from a directory row: pricing is the figures the vendor's own pricing page served, or an explicit note that it publishes none; licences are read rather than assumed; and the notes say the awkward part out loud — a single maintainer, an archived repository, a clause forbidding resale, a claim the commit history does not support. Nothing is listed that nobody read.

Ratings are "usefulness to a design-and-build studio shipping client work", not general quality. A brilliant consumer app can be rated Low here. Low-rated entries are hidden from the default browse view but are still listed and still searchable.

## Query it live instead of scraping

This catalogue is served over the Model Context Protocol, which is the accurate and current way to read it:

${siteUrl}/api/mcp

Read-only, no account and no key. Tools: search_toolbox (searches names, descriptions, categories, tags, keywords and the notes — so "MIT licence" and "single maintainer" work as queries), get_tool, get_starter (returns a prompt's full text), get_resource, browse_catalogue, recently_added. Setup for Claude, Cursor, VS Code and others: ${siteUrl}/mcp

## Sections

- [All tools](${siteUrl}/tools): ${counts.tools} tools with pricing, licence and a verdict on whether to build it yourself instead.
- [Starters](${siteUrl}/starters): ${counts.starters} prompts, skills, kits and collections. Each carries its full text, ready to use.
- [Resources](${siteUrl}/resources): ${counts.resources} articles, repositories and directories, each with the takeaway and the action noted against it.
- [DESIGN.md](${siteUrl}/design-md): ${designApps.length} design specifications reverse-engineered from well-known apps — colour, type, motion and layout.
- [Newly added](${siteUrl}/new): what has landed recently, newest first.
- [Full catalogue as text](${siteUrl}/llms-full.txt): every entry in one file.

## Rated most useful

${recommended
  .slice(0, 30)
  .map((tool) => line(tool, "tools", `${tool.pricing}. ${tool.what}`))
  .join("\n")}

## Starters worth knowing

${starters
  .filter((starter) => starter.recommended || starter.featured)
  .slice(0, 15)
  .map((starter) => line(starter, "starters", starter.summary))
  .join("\n")}

## Optional

- [Collections](${siteUrl}/collections): grouped sets for a particular job.
- [Resources index](${siteUrl}/resources): reading rather than tooling.
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
