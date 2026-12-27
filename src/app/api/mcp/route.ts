import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import {
  designApps,
  groups,
  recentlyAdded,
  resources,
  starters,
  tools,
} from "@/lib/data";
import { byRelevance, matchesTerms, parseQuery } from "@/lib/search";
import { siteUrl } from "@/lib/share";

/**
 * The toolbox as an MCP server, so an agent can read the shelf without a person
 * opening the site. Read-only and unauthenticated, serving exactly what the public
 * pages serve: there is no write path, and nothing here reads the admin fields.
 *
 * Search is the site's own matcher over the same per-record blob the pages use, so a
 * query typed here and a query typed into the site return the same thing in the same
 * order. Rebuilding a second, divergent search for agents is how the two drift.
 */

/** Fields that exist on a record but are nobody else's business. */
const PUBLIC_TOOL = (tool: (typeof tools)[number]) => ({
  name: tool.name,
  slug: tool.slug,
  url: `${siteUrl}/tools/${tool.slug}`,
  website: tool.website,
  what: tool.what,
  category: tool.category,
  pricing: tool.pricing,
  priceDetail: tool.priceDetail,
  usefulness: tool.usefulness,
  buildVerdict: tool.buildVerdict,
  /** Our own reading: licence, maintenance, what bites on client work. */
  notes: tool.notes,
  linkStatus: tool.linkStatus,
  addedAt: tool.addedAt,
});

const PUBLIC_STARTER = (starter: (typeof starters)[number]) => ({
  name: starter.name,
  slug: starter.slug,
  url: `${siteUrl}/starters/${starter.slug}`,
  type: starter.typeLabel,
  summary: starter.summary,
  description: starter.description,
  tags: starter.tags,
  techStack: starter.techStack,
  whatYouGet: starter.whatYouGet,
  install: starter.install,
  addedAt: starter.addedAt,
});

const PUBLIC_RESOURCE = (resource: (typeof resources)[number]) => ({
  name: resource.name,
  slug: resource.slug,
  url: `${siteUrl}/resources/${resource.slug}`,
  link: resource.link,
  resourceType: resource.resourceType,
  category: resource.category,
  takeaway: resource.takeaway,
  whatToDo: resource.whatToDo,
  cost: resource.cost,
  usefulness: resource.usefulness,
  notes: resource.notes,
  addedAt: resource.addedAt,
});

const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});

const notFound = (what: string, slug: string) => ({
  content: [
    {
      type: "text" as const,
      text: `No ${what} with the slug "${slug}". Use search_toolbox to find the right slug.`,
    },
  ],
  isError: true,
});

const KIND = z.enum(["tool", "starter", "resource", "design", "any"]);

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "search_toolbox",
      {
        title: "Search the Gitwork toolbox",
        description:
          "Search a hand-read catalogue of developer tools, prompts and resources. " +
          "Every entry was opened and written up by a person, so results carry real pricing, " +
          "licence terms and maintenance warnings rather than marketing copy. " +
          "Searches names, descriptions, categories, tags, keywords and our own notes — " +
          'so "MIT licence", "single maintainer" and "copy-paste" all work as queries.',
        inputSchema: z.object({
          query: z
            .string()
            .min(1)
            .describe('What you are looking for, e.g. "react component library" or "screen recorder"'),
          kind: KIND.default("any").describe("Narrow to one kind of entry"),
          limit: z.number().int().min(1).max(50).default(10),
        }),
      },
      async ({ query, kind, limit }) => {
        const terms = parseQuery(query);
        if (!terms.length) return json({ results: [], note: "Empty query." });

        const rank = <T,>(rows: T[], fields: (row: T) => { name: string; meta?: string; blurb?: string }) =>
          [...rows].sort(byRelevance(fields, terms));

        const results: Record<string, unknown>[] = [];
        const want = (k: string) => kind === "any" || kind === k;

        if (want("tool")) {
          results.push(
            ...rank(
              tools.filter((t) => matchesTerms(t.search, terms)),
              (t) => ({ name: t.name, meta: t.category, blurb: t.what }),
            ).map((t) => ({ kind: "tool", ...PUBLIC_TOOL(t) })),
          );
        }
        if (want("starter")) {
          results.push(
            ...rank(
              starters.filter((s) => matchesTerms(s.search, terms)),
              (s) => ({ name: s.name, meta: s.typeLabel, blurb: s.summary }),
            ).map((s) => ({ kind: "starter", ...PUBLIC_STARTER(s) })),
          );
        }
        if (want("resource")) {
          results.push(
            ...rank(
              resources.filter((r) => matchesTerms(r.search, terms)),
              (r) => ({ name: r.name, meta: r.resourceType, blurb: r.takeaway }),
            ).map((r) => ({ kind: "resource", ...PUBLIC_RESOURCE(r) })),
          );
        }
        if (want("design")) {
          results.push(
            ...designApps
              .filter((app) =>
                matchesTerms(`${app.name} ${app.category} ${app.summary} ${app.descriptor}`, terms),
              )
              .map((app) => ({
                kind: "design",
                name: app.name,
                slug: app.slug,
                url: `${siteUrl}/design-md/${app.slug}`,
                summary: app.summary,
              })),
          );
        }

        return json({
          query,
          matched: results.length,
          returned: Math.min(results.length, limit),
          results: results.slice(0, limit),
        });
      },
    );

    server.registerTool(
      "get_tool",
      {
        title: "Read one tool in full",
        description:
          "Everything recorded about one tool, including the full pricing detail and our notes — " +
          "licence, who maintains it, and anything that would bite on client work.",
        inputSchema: z.object({
          slug: z.string().min(1).describe("The tool's slug, from search_toolbox"),
        }),
      },
      async ({ slug }) => {
        const tool = tools.find((t) => t.slug === slug);
        return tool ? json(PUBLIC_TOOL(tool)) : notFound("tool", slug);
      },
    );

    server.registerTool(
      "get_starter",
      {
        title: "Read one starter, with its full prompt text",
        description:
          "Returns a prompt, skill, kit or collection in full — including the complete prompt text, " +
          "ready to use. This is the one tool here that hands back something you can run rather than read.",
        inputSchema: z.object({
          slug: z.string().min(1).describe("The starter's slug, from search_toolbox"),
        }),
      },
      async ({ slug }) => {
        const starter = starters.find((s) => s.slug === slug);
        if (!starter) return notFound("starter", slug);
        return json({
          ...PUBLIC_STARTER(starter),
          promptText: starter.promptText,
          promptWords: starter.promptWords,
        });
      },
    );

    server.registerTool(
      "get_resource",
      {
        title: "Read one resource in full",
        description:
          "An article, repo, directory or account we read, with the takeaway and the action we noted against it.",
        inputSchema: z.object({
          slug: z.string().min(1).describe("The resource's slug, from search_toolbox"),
        }),
      },
      async ({ slug }) => {
        const resource = resources.find((r) => r.slug === slug);
        return resource ? json(PUBLIC_RESOURCE(resource)) : notFound("resource", slug);
      },
    );

    server.registerTool(
      "browse_catalogue",
      {
        title: "See how the catalogue is organised",
        description:
          "The areas and categories, with counts, so you can narrow a search or see what is covered " +
          "before searching. Pass an area slug to list its categories and the tools in each.",
        inputSchema: z.object({
          area: z
            .string()
            .optional()
            .describe("An area slug from a previous call; omit to list the areas"),
        }),
      },
      async ({ area }) => {
        if (!area) {
          return json({
            totals: {
              tools: tools.length,
              starters: starters.length,
              resources: resources.length,
              designSpecs: designApps.length,
            },
            areas: groups.map((group) => ({
              slug: group.slug,
              name: group.name,
              count: group.count,
            })),
          });
        }
        const group = groups.find((g) => g.slug === area);
        if (!group) {
          return notFound("area", area);
        }
        const inArea = tools.filter((t) => t.group === area);
        const categories = new Map<string, string[]>();
        for (const tool of inArea) {
          categories.set(tool.category, [...(categories.get(tool.category) ?? []), tool.name]);
        }
        return json({
          area: group.name,
          tools: inArea.length,
          categories: [...categories]
            .sort((a, b) => b[1].length - a[1].length)
            .map(([name, names]) => ({ category: name, count: names.length, tools: names })),
        });
      },
    );

    server.registerTool(
      "recently_added",
      {
        title: "What has been added lately",
        description:
          "The newest entries, newest first — useful for catching what has landed since you last looked.",
        inputSchema: z.object({
          days: z.number().int().min(1).max(365).default(30),
          limit: z.number().int().min(1).max(100).default(25),
        }),
      },
      async ({ days, limit }) => {
        const cutoff = Date.now() - days * 86_400_000;
        const recent = recentlyAdded
          .filter((entry) => Date.parse(entry.addedAt) >= cutoff)
          .slice(0, limit)
          .map((entry) => {
            if (entry.kind === "tool") {
              const tool = tools.find((t) => t.slug === entry.slug);
              return tool ? { kind: "tool", ...PUBLIC_TOOL(tool) } : null;
            }
            if (entry.kind === "resource") {
              const resource = resources.find((r) => r.slug === entry.slug);
              return resource ? { kind: "resource", ...PUBLIC_RESOURCE(resource) } : null;
            }
            const starter = starters.find((s) => s.slug === entry.slug);
            return starter ? { kind: "starter", ...PUBLIC_STARTER(starter) } : null;
          })
          .filter(Boolean);
        return json({ days, count: recent.length, entries: recent });
      },
    );
  },
  {
    serverInfo: { name: "gitwork-toolbox", version: "1.0.0" },
  },
);

export { handler as GET, handler as POST };
