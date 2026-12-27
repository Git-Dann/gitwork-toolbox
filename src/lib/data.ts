import designMdJson from "@/data/generated/design-md.json";
import metaJson from "@/data/generated/meta.json";
import resourcesJson from "@/data/generated/resources.json";
import shortlistJson from "@/data/generated/shortlist.json";
import startersJson from "@/data/generated/starters.json";
import toolsJson from "@/data/generated/tools.json";
import type {
  DesignApp,
  DesignIndex,
  Meta,
  Resource,
  ShortlistSection,
  Starter,
  StarterType,
  Tool,
} from "./types";

export const meta = metaJson as Meta;
/**
 * Everything, private entries included. Only /admin should import these: an entry marked
 * private is one we hold but do not publish — Foundry's own build prompts, say, which
 * describe the studio's platform rather than anything a reader can use.
 */
export const allTools = toolsJson as Tool[];
export const allResources = resourcesJson as Resource[];
export const allStarters = startersJson as Starter[];

/**
 * The public shelf. Every page, the search index, the sitemap and the MCP server read
 * these, so a surface added later is private-safe without anyone remembering to filter.
 */
export const tools = allTools.filter((item) => !item.private);
export const resources = allResources.filter((item) => !item.private);
export const starters = allStarters.filter((item) => !item.private);
const shortlistSections = shortlistJson as ShortlistSection[];

/**
 * The one part of the old shortlist that lived nowhere else: seven things worth building
 * rather than buying, each with what prompted it. The rest of that page duplicated the
 * tools list, so it went; these are surfaced on /collections instead.
 */
export const buildCandidates = (shortlistSections.find((s) => s.number === 3)?.rows ?? []).map(
  (row) => {
    const [name, prompt, detail] = row.map((cell) => cell.join(" ").trim());
    return { name, prompt, detail };
  },
);

export const counts = meta.counts;
export const groups = meta.groups;

/** Empty until someone posts an addition — the UI hides the section when it is. */
export const recentlyAdded = meta.recentlyAdded ?? [];

/** Anything added in the last 30 days wears a NEW mark. */
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
export const isNew = (addedAt?: string) =>
  Boolean(addedAt) && Date.now() - Date.parse(addedAt as string) < THIRTY_DAYS;

/**
 * The additions still inside the NEW window. Static pages evaluate this at build
 * time, so the figure is only as fresh as the last deploy — which is fine, because
 * the site rebuilds whenever an entry is added, and that is when the count moves.
 */
export const newlyAdded = recentlyAdded.filter((entry) => isNew(entry.addedAt));

const bySlug = <T extends { slug: string }>(items: T[]) =>
  new Map(items.map((item) => [item.slug, item]));

const toolIndex = bySlug(tools);
const starterIndex = bySlug(starters);
const resourceIndex = bySlug(resources);
const groupIndex = new Map(groups.map((group) => [group.slug, group]));

export const getTool = (slug: string) => toolIndex.get(slug);
export const getStarter = (slug: string) => starterIndex.get(slug);
export const getResource = (slug: string) => resourceIndex.get(slug);
export const getGroup = (slug: string) => groupIndex.get(slug);

/** A pick is anything flagged Recommended in the portal, or rated High in the workbook. */
export const isPick = (item: { recommended: boolean; usefulness: string }) =>
  item.recommended || item.usefulness === "High";

/** Pinned first, then whatever order the list already had. */
const pinnedFirst = <T extends { pinned?: boolean }>(items: T[]) =>
  [...items].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

export const picks = {
  tools: pinnedFirst(tools.filter(isPick)),
  resources: pinnedFirst(resources.filter(isPick)),
};

export const recommended = {
  tools: pinnedFirst(tools.filter((tool) => tool.recommended)),
  resources: pinnedFirst(resources.filter((resource) => resource.recommended)),
  starters: starters.filter((starter) => starter.recommended),
};

const USEFULNESS_ORDER = ["High", "Medium", "Low", "None", "Unknown", "Not assessed"];

/** Every tool, best verdict first — recommended ones lead. */
export const rankedTools = [...tools].sort(
  (a, b) =>
    Number(b.pinned) - Number(a.pinned) ||
    Number(b.recommended) - Number(a.recommended) ||
    USEFULNESS_ORDER.indexOf(a.usefulness) - USEFULNESS_ORDER.indexOf(b.usefulness) ||
    a.name.localeCompare(b.name),
);

export const startersByType = (type: StarterType) =>
  starters.filter((starter) => starter.type === type);

export const featuredStarters = starters.filter(
  (starter) => starter.recommended || starter.featured,
);

export const starterCollections = startersByType("COLLECTION");

export const toolkits = [...startersByType("KIT"), ...startersByType("PLUGIN")];

export const toolsInGroup = (groupSlug: string) =>
  tools.filter((tool) => tool.group === groupSlug);

export const resourcesInGroup = (groupSlug: string) =>
  resources.filter((resource) => resource.group === groupSlug);

/** Same category first, then same area — used on detail pages. */
export function relatedTools(tool: Tool, limit = 6) {
  const sameCategory = tools.filter(
    (other) => other.slug !== tool.slug && other.category === tool.category,
  );
  const sameGroup = tools.filter(
    (other) =>
      other.slug !== tool.slug && other.category !== tool.category && other.group === tool.group,
  );
  return [...sameCategory, ...sameGroup]
    .sort((a, b) => Number(b.recommended) - Number(a.recommended))
    .slice(0, limit);
}

export function relatedStarters(starter: Starter, limit = 6) {
  const shared = (other: Starter) =>
    other.tags.filter((tag) => starter.tags.includes(tag)).length;
  return starters
    .filter((other) => other.slug !== starter.slug)
    .map((other) => ({ other, score: shared(other) + (other.type === starter.type ? 0.5 : 0) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.other.name.localeCompare(b.other.name))
    .slice(0, limit)
    .map((entry) => entry.other);
}

/**
 * Every topic, minus the prompt-library catch-all that covers 180 of them. The old
 * count >= 4 cut existed because the rail could only show eight rows; the topic dropdown
 * lists whatever the current selection holds, so a rare tag needs its label too.
 */
export const starterTags = meta.tags.filter((tag) => tag.tag !== "prompt-library");

/* ------------------------------------------------------------------ DESIGN.md */

export const designIndex = designMdJson as DesignIndex;
export const designApps = designIndex.apps;
export const designCategories = designIndex.categories;
export const designFlavours = designIndex.flavours;

const designBySlug = new Map(designApps.map((app) => [app.slug, app]));
export const getDesignApp = (slug: string) => designBySlug.get(slug);

export const designFlavour = (key: string) =>
  designFlavours.find((flavour) => flavour.key === key);

/** Where a spec sits under public/, and therefore its URL. */
export const designSpecPath = (app: DesignApp, key: string) =>
  `/design-md/${app.category}/${app.slug}/${designFlavour(key)?.file ?? "DESIGN.md"}`;

export const designCategoryLabel = (slug: string) =>
  designCategories.find((category) => category.slug === slug)?.label ?? slug;
