export type Pricing = "Free" | "Freemium" | "Paid";
export type LinkStatus = "ok" | "reviewed" | "warn" | "dead" | "unknown";
export type Usefulness = "High" | "Medium" | "Low" | "None" | "Unknown" | "Not assessed";
export type StarterType = "PROMPT" | "SKILL" | "KIT" | "COLLECTION" | "PLUGIN";

/** Flags set by Dan or Harry in the admin portal. */
export type AdminFlags = {
  recommended: boolean;
  approved: boolean;
  adminNote: string;
};

/** Set only on entries added after the original import. */
export type Added = {
  addedAt?: string;
  addedBy?: string;
};

export type RecentEntry = {
  kind: "tool" | "starter" | "resource" | "design";
  slug: string;
  name: string;
  descriptor: string;
  icon?: string | null;
  addedAt: string;
  addedBy: string;
  recommended: boolean;
  approved: boolean;
};

export type Tool = AdminFlags &
  Added & {
  slug: string;
  name: string;
  pricing: Pricing;
  category: string;
  group: string;
  what: string;
  priceDetail: string;
  linkStatus: LinkStatus;
  linkLabel: string;
  usefulness: Usefulness;
  buildVerdict: string;
  /** First in every list it appears in. One thing at a time, set by hand. */
  pinned: boolean;
  notes: string[];
  website: string;
  domain: string;
  icon: string | null;
  preview: string | null;
  /** Held but not published. Public exports in lib/data.ts filter these out. */
  private?: boolean;
  /** Every searchable field of this record, deduplicated to words. Never displayed. */
  search: string;
};

export type Resource = AdminFlags &
  Added & {
  slug: string;
  name: string;
  resourceType: string;
  category: string;
  group: string;
  takeaway: string;
  usefulness: Usefulness;
  whatToDo: string;
  /** First in every list it appears in. One thing at a time, set by hand. */
  pinned: boolean;
  notes: string[];
  cost: string;
  link: string;
  domain: string;
  icon: string | null;
  preview: string | null;
  /** Held but not published. Public exports in lib/data.ts filter these out. */
  private?: boolean;
  /** Every searchable field of this record, deduplicated to words. Never displayed. */
  search: string;
};

export type Starter = AdminFlags &
  Added & {
  slug: string;
  name: string;
  summary: string;
  description: string;
  type: StarterType;
  typeLabel: string;
  tags: string[];
  /** Held but not published. Public exports in lib/data.ts filter these out. */
  private?: boolean;
  /** Every searchable field of this record, deduplicated to words. Never displayed. */
  search: string;
  featured: boolean;
  whatYouGet: string[];
  install: string[];
  techStack: string[];
  keywords: string[];
  promptText: string;
  promptWords: number;
};

export type Group = {
  slug: string;
  name: string;
  blurb: string;
  count: number;
};

export type Category = {
  name: string;
  count: number;
  group: string;
};

export type Tag = {
  tag: string;
  count: number;
  label: string;
};

export type ShortlistSection = {
  number: number;
  title: string;
  slug: string;
  lead: string;
  columns: string[];
  rows: string[][][];
};

export type SearchEntry = {
  kind: "tool" | "starter" | "resource" | "design";
  slug: string;
  name: string;
  blurb: string;
  /** Searched but never displayed: full description, our notes, real pricing. */
  text?: string;
  meta: string;
  badge: string;
  pick: boolean;
};

export type Meta = {
  counts: Record<string, number>;
  groups: Group[];
  categories: Category[];
  tags: Tag[];
  types: Record<StarterType, { slug: string; singular: string; plural: string }>;
  /** Projections for context-aware facet counts in the sidebar. */
  toolFacets: { g: string; p: string; r: number; a: number; d: number }[];
  starterFacets: { t: string; g: string[]; r: number; f: number }[];
  overrides: { updatedAt: string | null; updatedBy: string | null };
  recentlyAdded: RecentEntry[];
};

/** The trimmed shape the client-side browsers and cards work with. */
export type ToolListItem = Pick<
  Tool,
  | "slug"
  | "name"
  | "what"
  | "category"
  | "group"
  | "pricing"
  | "usefulness"
  | "linkStatus"
  | "linkLabel"
  | "domain"
  | "recommended"
  | "approved"
  | "pinned"
  | "addedAt"
  | "icon"
  | "preview"
  | "search"
>;

export type StarterListItem = Pick<
  Starter,
  | "slug"
  | "name"
  | "summary"
  | "type"
  | "typeLabel"
  | "tags"
  | "featured"
  | "recommended"
  | "approved"
  | "addedAt"
  | "search"
>;

/** One row in the admin portal's editing table. */
export type AdminItem = {
  kind: "tools" | "resources" | "starters";
  slug: string;
  name: string;
  meta: string;
  /**
   * The one filter dimension the portal offers per tab: the area for tools and resources,
   * the type for starters. Starters have tags rather than an area, and a tag filter over
   * 150 topics is no use to someone working through a list.
   */
  bucket: string;
  bucketLabel: string;
  addedAt?: string;
  recommended: boolean;
  approved: boolean;
  note: string;
};

/* ------------------------------------------------------------------ DESIGN.md */

export type DesignFlavourKey = "neutral" | "swiftui" | "expo" | "android";

export type DesignFlavourMeta = {
  key: DesignFlavourKey;
  file: string;
  label: string;
  for: string;
};

export type DesignApp = {
  slug: string;
  name: string;
  category: string;
  summary: string;
  /** The opening descriptor, without the hex-and-typeface detail. Used on cards. */
  descriptor: string;
  accent: string | null;
  /** Keyed and byte-sized only — labels and paths are derived, see design-md.json. */
  flavours: { k: DesignFlavourKey; b: number }[];
  bytes: number;
};

export type DesignIndex = {
  flavours: DesignFlavourMeta[];
  apps: DesignApp[];
  categories: { slug: string; label: string; count: number }[];
  counts: { apps: number; specs: number; bytes: number };
};
