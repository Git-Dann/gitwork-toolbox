/**
 * Turns the sources in data/ into the typed JSON the app imports.
 *
 *   data/source/workbook-sheets.json   (from scripts/extract-workbook.py)
 *   data/source/foundry-starters.json  (Foundry Starters export)
 *   data/overrides.json                (flags set in the admin portal)
 *   data/additions.json                (entries added since, via the /toolbox-add skill)
 *        ->  src/data/generated/*.json
 *
 * Run with `npm run data`. It also runs as the first half of `npm run build`,
 * so a deploy can never ship stale data.
 *
 * Only rows Gitwork assessed itself are published. The 684 rows imported from
 * the 700 AI Toolkit directory are dropped here — unread listings with someone
 * else's unverified pricing labels are not worth browsing.
 */

import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src", "data", "generated");

const read = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const sheets = read("data/source/workbook-sheets.json");
const starterExport = read("data/source/foundry-starters.json");

/**
 * Slugs we hold but do not publish. Kept in its own file rather than on the record,
 * because the Foundry starters are synced from Foundry and a re-sync would quietly undo
 * a flag set on the entry itself.
 */
const withheld = read("data/private.json") ?? { starters: [], tools: [], resources: [] };

/**
 * De-branding applied to synced starters. The prompts are worth publishing; the studio's
 * name inside them is not, and foundry-sync overwrites the source, so an edit made there
 * would not survive. Applied longest-first, which is why the file's order matters.
 */
const rewrites = (read("data/rewrites.json") ?? { starters: [] }).starters ?? [];
const open = (value) => {
  let text = String(value ?? "");
  for (const [from, to] of rewrites) text = text.split(from).join(to);
  return text;
};
const isPrivate = (kind, slug, entry) =>
  Boolean(entry?.private) || (withheld[kind] ?? []).includes(slug);

// A withheld prompt reaching the source file means someone re-exported from Foundry over
// the top of the strip. Failing here is the point: this repository is public, so a silent
// pass would put the full text back where anyone can read it.
{
  const back = starterExport.filter((item) =>
    (withheld.starters ?? []).includes(item.slug ?? slugify(item.name ?? "")),
  );
  if (back.length) {
    throw new Error(
      `${back.length} withheld prompt(s) are back in data/source/foundry-starters.json: ` +
        `${back.map((item) => item.name).join(", ")}. ` +
        `Run \`npm run foundry-sync\` to strip them, or remove them from data/private.json if they are meant to be published.`,
    );
  }
}
const overrides = read("data/overrides.json");
const additions = read("data/additions.json");

/* ------------------------------------------------------------------ helpers */

const PARA = /\s*\|\|\s*/; // the workbook's in-cell paragraph separator

const clean = (v) =>
  (v ?? "")
    .toString()
    .replace(/ /g, " ")
    .trim();

const paragraphs = (v) =>
  clean(v)
    .split(PARA)
    .map((p) => p.trim())
    .filter(Boolean);

function slugify(value) {
  return clean(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

function uniqueSlug(base, taken) {
  const root = base || "item";
  let slug = root;
  let n = 2;
  while (taken.has(slug)) slug = `${root}-${n++}`;
  taken.add(slug);
  return slug;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Rows of a workbook tab as objects keyed by its header row. */
function table(tabName) {
  const rows = sheets[tabName];
  if (!rows) throw new Error(`missing tab: ${tabName}`);
  const header = rows[0].map(clean);
  return rows.slice(1).map((row) => {
    const record = {};
    header.forEach((key, i) => {
      if (key) record[key] = clean(row[i]);
    });
    return record;
  });
}

/** Admin flags for one item, defaulted. */
function flagsFor(kind, slug) {
  const entry = overrides?.[kind]?.[slug] ?? {};
  return {
    recommended: Boolean(entry.recommended),
    approved: Boolean(entry.approved),
    adminNote: clean(entry.note),
  };
}

/* --------------------------------------------------------------- categories */

// Our own rows use compound categories ("Design engineering / motion"), so they
// fold into a smaller set of areas for browsing.
const GROUPS = [
  {
    slug: "design-engineering",
    name: "Design Engineering",
    blurb: "Design-to-code, motion, component libraries and UI reference.",
    categories: [
      "Design engineering / component libraries",
      "Design engineering / marketing assets",
      "Design engineering / UI reference",
      "Design engineering / motion",
      "Design engineering / motion graphics",
      "Design engineering / design-to-code",
      "Design engineering / curated list",
      "Design engineering / canvas SDK",
      "Design engineering / icons",
      "Design engineering / illustration",
      "Design engineering / colour",
      "Design systems / AI reference",
      "Design systems / design engineering",
      "Design tools / editors",
      "Design tools / site builders",
      "Design engineering / diagrams",
      "Design research / iOS UI patterns",
      "Design research / UI patterns",
      "Generative UI / AI interfaces",
      "Motion / AI-generated animation",
      "Portfolio tooling / personal sites",
      "Design inspiration / reference management",
      "Creative coding / WebGL",
      "Design inspiration / social posts",
      "Design inspiration / page sections",
      "Web templates / marketplaces",
      "Design inspiration / micro-interactions",
      "Design inspiration / websites",
    ],
  },
  {
    slug: "ai-coding",
    name: "AI Coding",
    blurb: "Coding agents, code review, model plumbing and agency practice.",
    categories: [
      "AI coding",
      "AI coding / code review",
      "AI coding / agency ops",
      "AI coding / agent infrastructure",
      "AI coding / app builders",
      "AI coding / local models",
      "AI coding / model hosting",
      "AI coding / agent frameworks",
      "AI coding / conversational agents",
      "AI coding / model providers",
      "Data / analysis",
      "No-code / internal tools",
      "AI coding / developer news",
      "Developer tools / code editors",
      "Infra & graphics",
    ],
  },
  {
    slug: "mobile-and-apple",
    name: "Mobile & Apple",
    blurb: "App toolchains and platform APIs worth knowing about.",
    categories: ["Mobile & app dev", "Mobile & app dev / Apple APIs"],
  },
  {
    slug: "creative-and-assets",
    name: "Creative & Assets",
    blurb: "Asset generation, imagery and creative output.",
    categories: [
      "AI asset generation",
      "Video & streaming",
      "Video & capture / screen recording",
      "Video & capture / editing",
      "Video & capture / generation",
      "Audio / production",
      "Typography / free fonts",
      "Creative ops / image optimisation",
    ],
  },
  {
    slug: "workflow-and-mac",
    name: "Workflow & Mac",
    blurb: "Daily notes, launchers, remote control and desk hardware.",
    categories: [
      "Productivity / daily notes",
      "Productivity / meeting notes",
      "Productivity / dictation",
      "Productivity / email",
      "Productivity / planning",
      "Productivity / tasks",
      "Personal AI assistant",
      "Mac software / remote control",
      "Mac software / launcher utility",
      "Mac software / file handling",
      "Mac software / browsers",
      "Mac software / file transfer",
      "Mac software / tool discovery",
      "Mac software & hardware curation",
      "Agency ops / contracts",
      "Agency ops / messaging",
      "Marketing / link building",
      "AI hardware side project",
    ],
  },
  {
    slug: "discovery-and-reference",
    name: "Discovery & Reference",
    blurb: "Other people's directories, docs, funding and curation.",
    categories: [
      "Tool discovery",
      "Research / tools",
      "Engineering practice / production readiness",
      "Engineering practice / content moderation",
      "Funding & credits",
      "Newsletter lead magnet",
      "Unknown",
    ],
  },
];

const GROUP_BY_CATEGORY = new Map();
for (const group of GROUPS) {
  for (const category of group.categories) GROUP_BY_CATEGORY.set(category, group.slug);
}

const unmapped = new Set();

function groupFor(category) {
  const exact = GROUP_BY_CATEGORY.get(category);
  if (exact) return exact;

  const c = category.toLowerCase();
  const rules = [
    [/design|motion|generative ui|portfolio|ui reference/, "design-engineering"],
    [/coding|code|infra|model|agent/, "ai-coding"],
    [/mobile|ios|android|apple/, "mobile-and-apple"],
    [/asset|image|video|audio|stream/, "creative-and-assets"],
    [/productiv|note|mac software|hardware|assistant|launcher/, "workflow-and-mac"],
    [/director|discovery|curation|funding|reference|docs|unknown/, "discovery-and-reference"],
  ];
  for (const [pattern, slug] of rules) if (pattern.test(c)) return slug;

  unmapped.add(category);
  return "discovery-and-reference";
}

/* -------------------------------------------------------------------- icons */

// Icons are committed to public/icons by scripts/fetch-icons.mjs. Anything without
// one keeps its monogram.
const ICON_DIR = join(ROOT, "public", "icons");
const iconBySlug = new Map();
if (existsSync(ICON_DIR)) {
  for (const file of readdirSync(ICON_DIR)) {
    const slug = file.replace(/\.(png|svg|ico|jpg|jpeg|webp)$/i, "");
    if (slug !== file) iconBySlug.set(slug, `/icons/${file}`);
  }
}
const iconFor = (slug) => iconBySlug.get(slug) ?? null;

// Preview images (the site's own og:image) from scripts/fetch-previews.mjs.
const PREVIEW_DIR = join(ROOT, "public", "previews");
const previewBySlug = new Map();
if (existsSync(PREVIEW_DIR)) {
  for (const file of readdirSync(PREVIEW_DIR)) {
    const slug = file.replace(/\.(png|jpg|jpeg|webp)$/i, "");
    if (slug !== file) previewBySlug.set(slug, `/previews/${file}`);
  }
}
const previewFor = (slug) => previewBySlug.get(slug) ?? null;

/* ---------------------------------------------------------------- additions */

// Entries added after the original import. They are validated hard, because they
// are written by an agent session and a bad row should fail the build loudly
// rather than render as an empty card.
const PRICING_VALUES = ["Free", "Freemium", "Paid"];
const USEFULNESS_VALUES = ["High", "Medium", "Low", "None", "Unknown", "Not assessed"];
const STARTER_TYPES = ["PROMPT", "SKILL", "KIT", "COLLECTION", "PLUGIN"];

const REQUIRED = {
  tool: ["name", "website", "what", "category", "pricing"],
  resource: ["name", "link", "resourceType", "category", "takeaway"],
  starter: ["name", "summary", "type", "promptText"],
};

function validateAddition(entry, index) {
  const where = `additions.entries[${index}]${entry?.name ? ` (${entry.name})` : ""}`;
  const fail = (message) => {
    throw new Error(`${where}: ${message}`);
  };

  if (!entry || typeof entry !== "object") fail("must be an object");
  if (!REQUIRED[entry.kind]) fail(`kind must be one of tool, resource, starter — got ${entry.kind}`);

  for (const field of REQUIRED[entry.kind]) {
    if (!clean(entry[field])) fail(`${field} is required`);
  }

  if (entry.kind !== "starter") {
    const url = entry.kind === "tool" ? entry.website : entry.link;
    try {
      new URL(url);
    } catch {
      fail(`${entry.kind === "tool" ? "website" : "link"} is not a valid URL: ${url}`);
    }
  }

  if (entry.kind === "tool" && !PRICING_VALUES.includes(entry.pricing)) {
    fail(`pricing must be one of ${PRICING_VALUES.join(", ")}`);
  }
  if (entry.usefulness && !USEFULNESS_VALUES.includes(entry.usefulness)) {
    fail(`usefulness must be one of ${USEFULNESS_VALUES.join(", ")}`);
  }
  if (entry.kind === "starter" && !STARTER_TYPES.includes(entry.type)) {
    fail(`type must be one of ${STARTER_TYPES.join(", ")}`);
  }
  if (!entry.addedAt || Number.isNaN(Date.parse(entry.addedAt))) {
    fail("addedAt must be an ISO timestamp");
  }
}

const additionEntries = additions.entries ?? [];
additionEntries.forEach(validateAddition);

const additionsByKind = {
  tool: additionEntries.filter((entry) => entry.kind === "tool"),
  resource: additionEntries.filter((entry) => entry.kind === "resource"),
  starter: additionEntries.filter((entry) => entry.kind === "starter"),
};

/* -------------------------------------------------------------------- tools */

const LINK_STATUS = {
  OK: { status: "ok", label: "Live" },
  "Reviewed in detail": { status: "reviewed", label: "Reviewed in detail" },
  "Blocked bot check (likely OK)": { status: "warn", label: "Bot-blocked (likely live)" },
  "Not resolving": { status: "dead", label: "Not resolving" },
  "Dead (404)": { status: "dead", label: "Dead (404)" },
  "Dead (410)": { status: "dead", label: "Dead (410)" },
  "Payment required (402)": { status: "warn", label: "Paywalled (402)" },
  "Check (500)": { status: "warn", label: "Server error (500)" },
};

const PRICING_TABS = [
  ["Free tools", "Free"],
  ["Freemium tools", "Freemium"],
  ["Paid tools", "Paid"],
];

// Rows imported from the directory are dropped; only our own assessments ship.
const KEEP_SOURCE = "Dan's links";

const toolSlugs = new Set();
const tools = [];

for (const [tab, pricing] of PRICING_TABS) {
  for (const row of table(tab)) {
    const name = row["Tool"];
    if (!name || row["Source"] !== KEEP_SOURCE) continue;

    const category = row["Category"] || "Unknown";
    const linkRaw = row["Link check"];
    const link = LINK_STATUS[linkRaw] ?? { status: "unknown", label: linkRaw || "Unchecked" };
    const website = row["Website"];
    const slug = uniqueSlug(slugify(name), toolSlugs);

    tools.push({
      slug,
      name,
      pricing,
      category,
      group: groupFor(category),
      what: row["What it does"],
      priceDetail: row["Price detail"],
      linkStatus: link.status,
      linkLabel: link.label,
      usefulness: row["Useful to Gitwork"] || "Not assessed",
      buildVerdict: row["Build ourselves?"] || "Not assessed",
      pinned: false,
      notes: paragraphs(row["Notes / watch out for"]),
      website,
      domain: domainOf(website),
      icon: iconFor(slug),
      preview: previewFor(slug),
      ...flagsFor("tools", slug),
    });
  }
}

for (const entry of additionsByKind.tool) {
  const category = clean(entry.category) || "Unknown";
  const website = clean(entry.website);
  const slug = uniqueSlug(clean(entry.slug) || slugify(entry.name), toolSlugs);
  const link = LINK_STATUS[entry.linkCheck] ?? LINK_STATUS["Reviewed in detail"];

  tools.push({
    slug,
    name: clean(entry.name),
    pricing: entry.pricing,
    category,
    group: groupFor(category),
    what: clean(entry.what),
    priceDetail: clean(entry.priceDetail),
    linkStatus: link.status,
    linkLabel: link.label,
    usefulness: entry.usefulness || "Not assessed",
    buildVerdict: clean(entry.buildVerdict) || "Not assessed",
    // Pinned means first in every list it appears in — one deliberate top of the pile.
    pinned: Boolean(entry.pinned),
    notes: (entry.notes ?? []).map(clean).filter(Boolean),
    website,
    domain: domainOf(website),
    icon: iconFor(slug),
    preview: previewFor(slug),
    addedAt: entry.addedAt,
    addedBy: clean(entry.addedBy),
    // Flags can be set inline on the entry, and the portal can still override them.
    ...{
      recommended: Boolean(entry.recommended),
      approved: Boolean(entry.approved),
      adminNote: clean(entry.note),
      ...(overrides.tools?.[slug] ? flagsFor("tools", slug) : {}),
    },
  });
}

/* ---------------------------------------------------------------- resources */

// Three rows are flagged "NOT A TOOL - file elsewhere": a private billing page, a
// private Notion page and a photography business that belongs in the CRM. They
// stay out of the published site.
const EXCLUDED_CATEGORY = "NOT A TOOL - file elsewhere";

const resourceSlugs = new Set();
const resources = table("Resources")
  .filter((row) => row["Item"] && row["Category"] !== EXCLUDED_CATEGORY)
  .map((row) => {
    const category = row["Category"] || "Unknown";
    const link = row["Link"];
    const slug = uniqueSlug(slugify(row["Item"]), resourceSlugs);
    return {
      slug,
      name: row["Item"],
      resourceType: row["Resource type"] || "Reference",
      category,
      group: groupFor(category),
      takeaway: row["What it is / the takeaway"],
      usefulness: row["Useful to Gitwork"] || "Not assessed",
      whatToDo: row["What to do with it"],
      pinned: false,
      notes: paragraphs(row["Notes / watch out for"]),
      cost: row["Cost"] || "—",
      link,
      domain: domainOf(link),
      icon: iconFor(slug),
      preview: previewFor(slug),
      ...flagsFor("resources", slug),
    };
  });

for (const entry of additionsByKind.resource) {
  const category = clean(entry.category) || "Unknown";
  const link = clean(entry.link);
  const slug = uniqueSlug(clean(entry.slug) || slugify(entry.name), resourceSlugs);

  resources.push({
    slug,
    name: clean(entry.name),
    resourceType: clean(entry.resourceType) || "Reference",
    category,
    group: groupFor(category),
    takeaway: clean(entry.takeaway),
    usefulness: entry.usefulness || "Not assessed",
    whatToDo: clean(entry.whatToDo),
    pinned: Boolean(entry.pinned),
    notes: (entry.notes ?? []).map(clean).filter(Boolean),
    cost: clean(entry.cost) || "—",
    link,
    domain: domainOf(link),
    icon: iconFor(slug),
    preview: previewFor(slug),
    addedAt: entry.addedAt,
    addedBy: clean(entry.addedBy),
    ...{
      recommended: Boolean(entry.recommended),
      approved: Boolean(entry.approved),
      adminNote: clean(entry.note),
      ...(overrides.resources?.[slug] ? flagsFor("resources", slug) : {}),
    },
  });
}

/* ----------------------------------------------------------------- starters */

const TYPE_META = {
  PROMPT: { slug: "prompts", singular: "Prompt", plural: "Prompts" },
  SKILL: { slug: "skills", singular: "Skill", plural: "Skills" },
  KIT: { slug: "kits", singular: "Kit", plural: "Kits" },
  COLLECTION: { slug: "collections", singular: "Collection", plural: "Collections" },
  PLUGIN: { slug: "plugins", singular: "Plugin", plural: "Plugins" },
};

const starterSlugs = new Set();
const starters = starterExport.map((item) => {
  const content = item.content ?? {};
  const promptText = open(clean(content.promptText));
  const slug = uniqueSlug(item.slug || slugify(item.name), starterSlugs);
  return {
    slug,
    name: item.name,
    summary: open(item.summary),
    description: open(item.description),
    type: item.type,
    typeLabel: TYPE_META[item.type]?.singular ?? item.type,
    tags: item.tags ?? [],
    featured: Boolean(item.featured),
    whatYouGet: content.whatYouGet ?? [],
    install: content.install ?? [],
    techStack: content.techStack ?? [],
    keywords: content.keywords ?? [],
    promptText,
    promptWords: promptText ? promptText.split(/\s+/).length : 0,
    private: isPrivate("starters", slug, item),
    ...flagsFor("starters", slug),
  };
});

for (const entry of additionsByKind.starter) {
  const slug = uniqueSlug(clean(entry.slug) || slugify(entry.name), starterSlugs);
  const promptText = clean(entry.promptText);

  starters.push({
    slug,
    name: clean(entry.name),
    summary: clean(entry.summary),
    description: entry.description ?? "",
    type: entry.type,
    typeLabel: TYPE_META[entry.type]?.singular ?? entry.type,
    tags: entry.tags ?? [],
    featured: Boolean(entry.featured),
    whatYouGet: entry.whatYouGet ?? [],
    install: entry.install ?? [],
    techStack: entry.techStack ?? [],
    keywords: entry.keywords ?? [],
    promptText,
    promptWords: promptText ? promptText.split(/\s+/).length : 0,
    // Held but not published — see src/lib/data.ts. Foundry's own build prompts describe
    // the studio's platform rather than anything a reader can act on.
    private: isPrivate("starters", slug, entry),
    addedAt: entry.addedAt,
    addedBy: clean(entry.addedBy),
    ...{
      recommended: Boolean(entry.recommended),
      approved: Boolean(entry.approved),
      adminNote: clean(entry.note),
      ...(overrides.starters?.[slug] ? flagsFor("starters", slug) : {}),
    },
  });
}

const tagCounts = new Map();
for (const starter of starters) {
  for (const tag of starter.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
}
const tags = [...tagCounts.entries()]
  .map(([tag, count]) => ({
    tag,
    count,
    label: tag.replace(/-and-/g, " & ").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
  }))
  .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

/* ---------------------------------------------------- editorial: shortlist */

// The "Shortlist & actions" tab is the decision view: numbered sections, each
// with a lead line, a header row and rows of the same width. Section 6 lists the
// private links excluded above, so it is dropped here too.
function parseShortlist() {
  const rows = sheets["Shortlist & actions"].map((row) => row.map(clean).slice(1));
  const sections = [];
  let current = null;

  for (const row of rows) {
    const [first, ...rest] = row;
    const filled = row.filter(Boolean);
    if (!filled.length) continue;

    const heading = first.match(/^(\d+)\.\s*(.+)$/);
    if (heading && filled.length === 1) {
      current = {
        number: Number(heading[1]),
        title: heading[2],
        slug: slugify(heading[2]),
        lead: "",
        columns: [],
        rows: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) continue;

    if (filled.length === 1) {
      if (!current.lead) current.lead = first;
      continue;
    }
    if (!current.columns.length) {
      current.columns = [first, ...rest].filter(Boolean);
      continue;
    }
    current.rows.push([first, ...rest].map((cell) => paragraphs(cell)));
  }

  return sections.filter((section) => section.number <= 5);
}

const shortlist = parseShortlist();

/* -------------------------------------------------------------- collections */

const groupCounts = new Map();
for (const tool of tools) groupCounts.set(tool.group, (groupCounts.get(tool.group) ?? 0) + 1);
for (const resource of resources) {
  groupCounts.set(resource.group, (groupCounts.get(resource.group) ?? 0) + 1);
}

const groups = GROUPS.map(({ slug, name, blurb }) => ({
  slug,
  name,
  blurb,
  count: groupCounts.get(slug) ?? 0,
})).filter((group) => group.count > 0);

const categoryCounts = new Map();
for (const tool of tools) {
  categoryCounts.set(tool.category, (categoryCounts.get(tool.category) ?? 0) + 1);
}
const categories = [...categoryCounts.entries()]
  .map(([name, count]) => ({ name, count, group: groupFor(name) }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

/* ----------------------------------------------------------- newly added */

// Only entries added after the original import carry an addedAt, so this list is
// empty until someone starts posting — which is exactly when the section appears.
const recentlyAdded = [
  ...tools
    .filter((tool) => tool.addedAt)
    .map((tool) => ({
      kind: "tool",
      slug: tool.slug,
      name: tool.name,
      descriptor: tool.category.split(" / ")[0],
      icon: tool.icon,
      addedAt: tool.addedAt,
      addedBy: tool.addedBy ?? "",
      recommended: tool.recommended,
      approved: tool.approved,
    })),
  ...starters
    .filter((starter) => starter.addedAt)
    .map((starter) => ({
      kind: "starter",
      slug: starter.slug,
      name: starter.name,
      descriptor: starter.typeLabel,
      addedAt: starter.addedAt,
      addedBy: starter.addedBy ?? "",
      recommended: starter.recommended,
      approved: starter.approved,
    })),
  ...resources
    .filter((resource) => resource.addedAt)
    .map((resource) => ({
      kind: "resource",
      slug: resource.slug,
      name: resource.name,
      descriptor: resource.resourceType,
      icon: resource.icon,
      addedAt: resource.addedAt,
      addedBy: resource.addedBy ?? "",
      recommended: resource.recommended,
      approved: resource.approved,
    })),
].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));

/* ------------------------------------------------------------------ facets */

// Small projections the sidebar uses to count each filter option against the
// filters already applied, so it can hide anything that would return nothing.
const toolFacets = tools.map((tool) => ({
  g: tool.group,
  p: tool.pricing,
  r: tool.recommended ? 1 : 0,
  a: tool.approved ? 1 : 0,
  d: tool.linkStatus === "dead" ? 1 : 0,
}));

const starterFacets = starters.map((starter) => ({
  t: starter.type,
  g: starter.tags.filter((tag) => tag !== "prompt-library"),
  r: starter.recommended ? 1 : 0,
  f: starter.featured ? 1 : 0,
}));

/* ------------------------------------------------------------ search index */

const shorten = (value, max = 130) => {
  const text = clean(value);
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

const isPick = (item) => item.recommended || item.usefulness === "High";

/**
 * One searchable blob per record, attached here so that every search box on the site —
 * the command palette, tools, starters, resources — looks at exactly the same text. Each
 * surface used to search a different handful of fields, so the same query gave different
 * answers depending on where you typed it, and whole vocabularies were unreachable: 265
 * tags, 719 keywords, every one of our notes, every licence and price we recorded.
 *
 * Deduplicated to unique words. A query is split on whitespace and no term ever spans a
 * word, so dropping repeats cannot lose a match, and it takes roughly a third off.
 *
 * Prompt bodies are deliberately excluded: they take the index from 182KB to 385KB
 * gzipped on their own, and a starter is found by its name, summary, tags and keywords
 * long before anyone searches for a phrase buried inside one.
 */
const searchBlob = (parts) => {
  const seen = new Set();
  for (const part of parts) {
    if (!part) continue;
    for (const word of String(part).toLowerCase().split(/[^a-z0-9+#.]+/)) {
      if (word.length > 1) seen.add(word);
    }
  }
  return [...seen].join(" ");
};

for (const t of tools) {
  t.search = searchBlob([
    t.name, t.what, t.category, t.domain, ...(t.notes ?? []),
    t.priceDetail, t.buildVerdict, t.pricing, t.usefulness, t.linkLabel,
  ]);
}
for (const s of starters) {
  s.search = searchBlob([
    s.name, s.summary, s.description, s.typeLabel,
    ...(s.tags ?? []), ...(s.techStack ?? []), ...(s.keywords ?? []),
    ...(s.whatYouGet ?? []), ...(s.install ?? []),
  ]);
}
for (const r of resources) {
  r.search = searchBlob([
    r.name, r.takeaway, r.whatToDo, r.category, r.resourceType,
    ...(r.notes ?? []), r.cost, r.domain,
  ]);
}

/**
 * Everything the public side is allowed to see. The search index is served at
 * /search-index.json and the counts are rendered on every page, so a withheld entry
 * reaching either of those makes the flag worthless.
 */
const publicTools = tools.filter((t) => !t.private);
const publicStarters = starters.filter((s) => !s.private);
const publicResources = resources.filter((r) => !r.private);

const searchIndex = [
  ...publicTools.map((t) => ({
    kind: "tool",
    slug: t.slug,
    name: t.name,
    blurb: shorten(t.what),
    text: t.search,
    meta: t.category,
    badge: t.pricing,
    pick: isPick(t),
  })),
  ...publicStarters.map((s) => ({
    kind: "starter",
    slug: s.slug,
    name: s.name,
    blurb: shorten(s.summary),
    text: s.search,
    meta: s.typeLabel,
    badge: s.typeLabel,
    pick: s.recommended || s.featured,
  })),
  ...publicResources.map((r) => ({
    kind: "resource",
    slug: r.slug,
    name: r.name,
    blurb: shorten(r.takeaway),
    text: r.search,
    meta: r.resourceType,
    badge: "Resource",
    pick: isPick(r),
  })),
];

/* -------------------------------------------------------------------- write */

const counts = {
  tools: tools.length,
  free: tools.filter((t) => t.pricing === "Free").length,
  freemium: tools.filter((t) => t.pricing === "Freemium").length,
  paid: tools.filter((t) => t.pricing === "Paid").length,
  picks: tools.filter(isPick).length + resources.filter(isPick).length,
  recommended:
    tools.filter((t) => t.recommended).length +
    resources.filter((r) => r.recommended).length +
    starters.filter((s) => s.recommended).length,
  approved:
    tools.filter((t) => t.approved).length +
    resources.filter((r) => r.approved).length +
    starters.filter((s) => s.approved).length,
  starters: publicStarters.length,
  prompts: publicStarters.filter((s) => s.type === "PROMPT").length,
  skills: publicStarters.filter((s) => s.type === "SKILL").length,
  kits: publicStarters.filter((s) => s.type === "KIT").length,
  starterCollections: publicStarters.filter((s) => s.type === "COLLECTION").length,
  plugins: publicStarters.filter((s) => s.type === "PLUGIN").length,
  resources: resources.length,
  categories: categories.length,
  entries: publicTools.length + publicResources.length + publicStarters.length,
  recent: recentlyAdded.length,
};

mkdirSync(OUT_DIR, { recursive: true });

const files = {
  "tools.json": tools,
  "resources.json": resources,
  "starters.json": starters,
  "search-index.json": searchIndex,
  "meta.json": {
    counts,
    groups,
    categories,
    tags,
    types: TYPE_META,
    toolFacets,
    starterFacets,
    overrides: { updatedAt: overrides.updatedAt ?? null, updatedBy: overrides.updatedBy ?? null },
    recentlyAdded,
  },
  "shortlist.json": shortlist,
};

for (const [name, payload] of Object.entries(files)) {
  writeFileSync(join(OUT_DIR, name), `${JSON.stringify(payload)}\n`);
}

// The command palette fetches its index on first open rather than shipping it
// in every page's payload, so it also lands in public/.
mkdirSync(join(ROOT, "public"), { recursive: true });
writeFileSync(join(ROOT, "public", "search-index.json"), `${JSON.stringify(searchIndex)}\n`);

if (unmapped.size) {
  console.warn(`⚠ categories with no explicit group: ${[...unmapped].join(", ")}`);
}
console.log(
  `data: ${counts.tools} tools · ${counts.resources} resources · ${counts.starters} starters · ` +
    `${counts.recommended} recommended · ${counts.approved} approved · ${counts.recent} newly added`,
);
