"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CompactRow, ToolCard, ToolRow } from "@/components/cards";
import { SearchField, Select, useFilterWriter } from "@/components/filter-ui";
import { byRelevance, matchesTerms, parseQuery } from "@/lib/search";
import type { Group, ToolListItem } from "@/lib/types";

/** Resources share the same areas as tools, so an area view lists both. */
export type ResourceListItem = {
  slug: string;
  name: string;
  resourceType: string;
  group: string;
  recommended: boolean;
  approved: boolean;
  icon: string | null;
};

type Sort = "verdict" | "name" | "category";

const SORTS: { value: Sort; label: string }[] = [
  { value: "verdict", label: "Verdict" },
  { value: "name", label: "A–Z" },
  { value: "category", label: "Category" },
];

const PRICING = ["Free", "Freemium", "Paid"] as const;

/**
 * Rows are a fifth the height of a card, so the list view can show far more before the
 * page becomes a wall. Unpaginated, 254 rows ran to 27,000px on a phone.
 */
const CARDS_PAGE = 36;
const ROWS_PAGE = 60;

const VIEWS = [
  { value: "rows", label: "List" },
  { value: "cards", label: "Cards" },
] as const;

const VERDICTS = [
  { value: "recommended", label: "Recommended" },
  { value: "approved", label: "Gitwork approved" },
] as const;

/**
 * Ratings that keep a tool out of the default view. We wrote these verdicts ourselves and
 * then rendered them identically to everything else, which made 309 rows read as one
 * undifferentiated pile. They stay listed, searchable and one click away.
 */
const LOW_VALUE = new Set(["Low", "None"]);

/** Filter value standing for every category in this area that holds a single tool. */
const OTHER = "__other";

const USEFULNESS_RANK: Record<string, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
  Unknown: 3,
  None: 4,
  "Not assessed": 5,
};

/**
 * Every control sits above the grid it controls: search, then area, pricing, verdict and
 * sort as dropdowns. All of it round-trips through the URL, so a filtered view can be
 * pasted to someone.
 *
 * Option counts are computed against the filters already applied — the number next to
 * "Free" is how many results choosing it would actually give — and an option that would
 * empty the grid is not offered at all.
 */
export function ToolBrowser({
  tools,
  resources,
  groups,
}: {
  tools: ToolListItem[];
  resources: ResourceListItem[];
  groups: Group[];
}) {
  const params = useSearchParams();

  const group = params.get("group") ?? "";
  const pricing = params.get("price") ?? "";
  // Recommended and approved were separate toggles and are now one dropdown. Old links
  // carrying either param still resolve, with recommended winning if both are set.
  const verdict = params.get("recommended") === "1"
    ? "recommended"
    : params.get("approved") === "1"
      ? "approved"
      : "";
  const hideDead = params.get("dead") !== "1";
  const cat = params.get("cat") ?? "";
  const showLow = params.get("low") === "1";
  const view = params.get("view") === "cards" ? "cards" : "rows";

  const [query, setQuery] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState<Sort>((params.get("sort") as Sort) ?? "verdict");
  const page = view === "cards" ? CARDS_PAGE : ROWS_PAGE;
  const [limit, setLimit] = useState(page);
  const lastWritten = useRef<string | null>(null);
  const write = useFilterWriter("/tools");

  /**
   * Browsing is curated; searching is not. The low-rating default exists so the list
   * reads as a shelf rather than a dump, but it also made 55 listed tools unfindable by
   * their own name — searching "Storyset" returned nothing while Storyset sat on the
   * site. Typing a query is an explicit request, so it reaches everything.
   */
  const searching = query.trim().length > 0;

  // Mirror search and sort back into the URL without stamping on the rail's filters.
  useEffect(() => {
    const next = new URLSearchParams(params.toString());
    if (query.trim()) next.set("q", query.trim());
    else next.delete("q");
    if (sort !== "verdict") next.set("sort", sort);
    else next.delete("sort");
    const search = next.toString();
    if (search === params.toString() || search === lastWritten.current) return;
    lastWritten.current = search;
    window.history.replaceState(null, "", search ? `/tools?${search}` : "/tools");
  }, [query, sort, params]);

  // Adopt a query typed or linked from elsewhere.
  useEffect(() => {
    const incoming = params.get("q") ?? "";
    setQuery((current) => (current === incoming ? current : incoming));
  }, [params]);

  /**
   * Category counts inside the current area, computed without the category filter so each
   * option can say what choosing it would give. Written out rather than routed through
   * matches(), because matches() depends on the thin-category set derived from this.
   */
  const areaCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tool of tools) {
      if (group && tool.group !== group) continue;
      if (pricing && tool.pricing !== pricing) continue;
      if (verdict === "recommended" && !tool.recommended) continue;
      if (verdict === "approved" && !tool.approved) continue;
      if (hideDead && tool.linkStatus === "dead") continue;
      if (!showLow && !searching && LOW_VALUE.has(tool.usefulness)) continue;
      counts.set(tool.category, (counts.get(tool.category) ?? 0) + 1);
    }
    return counts;
  }, [tools, group, pricing, verdict, hideDead, showLow, searching]);

  /**
   * 24 of the 69 categories hold a single tool, so a flat category list is mostly dead
   * ends. Singletons collect under one "Other" option instead of each getting a row.
   */
  const thinCategories = useMemo(
    () => new Set([...areaCategoryCounts].filter(([, n]) => n === 1).map(([name]) => name)),
    [areaCategoryCounts],
  );

  // One matcher, so the counts and the grid can never disagree about what a filter means.
  const matches = useMemo(
    () =>
      (
        tool: ToolListItem,
        over: { group?: string; pricing?: string; verdict?: string; cat?: string } = {},
      ) => {
        const g = over.group ?? group;
        const p = over.pricing ?? pricing;
        const v = over.verdict ?? verdict;
        const c = over.cat ?? cat;
        if (g && tool.group !== g) return false;
        if (p && tool.pricing !== p) return false;
        if (v === "recommended" && !tool.recommended) return false;
        if (v === "approved" && !tool.approved) return false;
        if (hideDead && tool.linkStatus === "dead") return false;
        if (!showLow && !searching && LOW_VALUE.has(tool.usefulness)) return false;
        if (c === OTHER && !thinCategories.has(tool.category)) return false;
        if (c && c !== OTHER && tool.category !== c) return false;
        return true;
      },
    [group, pricing, verdict, hideDead, cat, showLow, thinCategories, searching],
  );

  const countWith = (over: { group?: string; pricing?: string; verdict?: string; cat?: string }) =>
    tools.filter((tool) => matches(tool, over)).length;

  const catOptions = useMemo(() => {
    const named = [...areaCategoryCounts]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, n]) => ({ value: name, label: `${name.split(" / ")[1] ?? name} (${n})` }));
    const total = [...areaCategoryCounts.values()].reduce((sum, n) => sum + n, 0);
    const options = [{ value: "", label: `All categories (${total})` }, ...named];
    if (thinCategories.size > 1) {
      options.push({ value: OTHER, label: `Other (${thinCategories.size})` });
    }
    // A category whose count has fallen to one (or zero) under another filter drops out
    // of the list above while still filtering the grid. Keep the active one offered, or
    // the control disappears and only Clear can undo it.
    if (cat && cat !== OTHER && !options.some((option) => option.value === cat)) {
      options.push({
        value: cat,
        label: `${cat.split(" / ")[1] ?? cat} (${areaCategoryCounts.get(cat) ?? 0})`,
      });
    }
    return options;
  }, [areaCategoryCounts, thinCategories, cat]);

  /**
   * How many rows the low-rating default is holding back, under everything else currently
   * applied. Shown as the toggle label, so the filter is never silently subtracting.
   */
  const lowHidden = useMemo(() => {
    if (showLow || searching) return 0;
    const terms = parseQuery(query);
    return tools.filter((tool) => {
      if (!LOW_VALUE.has(tool.usefulness)) return false;
      if (group && tool.group !== group) return false;
      if (pricing && tool.pricing !== pricing) return false;
      if (verdict === "recommended" && !tool.recommended) return false;
      if (verdict === "approved" && !tool.approved) return false;
      if (hideDead && tool.linkStatus === "dead") return false;
      if (cat === OTHER && !thinCategories.has(tool.category)) return false;
      if (cat && cat !== OTHER && tool.category !== cat) return false;
      return matchesTerms(`${tool.name} ${tool.what} ${tool.category} ${tool.domain}`, terms);
    }).length;
  }, [tools, showLow, searching, group, pricing, verdict, hideDead, query, cat, thinCategories]);

  const areaOptions = useMemo(() => {
    // An area holding only resources still leads somewhere — the area view lists them
    // beneath the grid — so it stays offered at zero tools. That only holds while nothing
    // else is narrowing though: pricing and verdict apply to tools and not to resources,
    // so under those filters a zero-tool area really is a dead end and is dropped.
    const narrowed = Boolean(pricing || verdict);
    const options = groups
      // Choosing an area clears the category, so each area is counted without it.
      .map((item) => ({ item, count: countWith({ group: item.slug, cat: "" }) }))
      .filter(
        (o) =>
          o.count > 0 ||
          group === o.item.slug ||
          (!narrowed && o.item.count > 0),
      )
      .map((o) => ({ value: o.item.slug, label: `${o.item.name} (${o.count})` }));
    return [{ value: "", label: `All areas (${countWith({ group: "", cat: "" })})` }, ...options];
  }, [groups, tools, group, pricing, verdict, hideDead, cat, showLow, thinCategories]);

  const pricingOptions = useMemo(() => {
    const options = PRICING.map((tier) => ({ tier, count: countWith({ pricing: tier }) }))
      .filter((o) => o.count > 0 || pricing === o.tier)
      .map((o) => ({ value: o.tier, label: `${o.tier} (${o.count})` }));
    return [{ value: "", label: `Any pricing (${countWith({ pricing: "" })})` }, ...options];
  }, [tools, group, pricing, verdict, hideDead, cat, showLow, thinCategories]);

  const verdictOptions = useMemo(() => {
    const options = VERDICTS.map((item) => ({ item, count: countWith({ verdict: item.value }) }))
      .filter((o) => o.count > 0 || verdict === o.item.value)
      .map((o) => ({ value: o.item.value, label: `${o.item.label} (${o.count})` }));
    return [{ value: "", label: `Any verdict (${countWith({ verdict: "" })})` }, ...options];
  }, [tools, group, pricing, verdict, hideDead, cat, showLow, thinCategories]);

  const filtered = useMemo(() => {
    const terms = parseQuery(query);
    const relevance = terms.length
      ? byRelevance<ToolListItem>(
          (tool) => ({ name: tool.name, meta: tool.category, blurb: tool.what }),
          terms,
        )
      : null;
    return tools
      .filter((tool) => {
        if (!matches(tool)) return false;
        return matchesTerms(
          `${tool.name} ${tool.what} ${tool.category} ${tool.domain}`,
          terms,
        );
      })
      .sort((a, b) => {
        // An explicit A–Z or Category choice wins; the default yields to the query.
        if (relevance && sort === "verdict") {
          const byScore = relevance(a, b);
          if (byScore) return byScore;
        }
        if (sort === "name") return a.name.localeCompare(b.name);
        if (sort === "category") {
          return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
        }
        return (
          Number(b.recommended) - Number(a.recommended) ||
          USEFULNESS_RANK[a.usefulness] - USEFULNESS_RANK[b.usefulness] ||
          a.name.localeCompare(b.name)
        );
      });
  }, [tools, query, matches, sort]);

  // The area counts include resources, so an area view has to show them too.
  const areaResources = useMemo(() => {
    // Resources carry no tool category, so under one they would be a block of unrelated
    // rows below a short, specific list.
    if (!group || cat) return [];
    const terms = parseQuery(query);
    return resources.filter(
      (resource) =>
        resource.group === group &&
        matchesTerms(`${resource.name} ${resource.resourceType}`, terms),
    );
  }, [resources, group, cat, query]);

  // Any change to what is being listed starts the page count again.
  useEffect(() => {
    setLimit(page);
  }, [page, query, group, cat, pricing, verdict, showLow, sort]);

  const groupName = groups.find((item) => item.slug === group)?.name;
  const hasFilter = Boolean(group || cat || pricing || verdict || showLow || query.trim());

  return (
    <div>
      <div className="flex flex-col gap-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search tools…" />
        <div className="flex flex-wrap gap-2">
          <Select
            ariaLabel="Area"
            value={group}
            onChange={(value) => write({ group: value, cat: null })}
            options={areaOptions}
          />
          {group && (catOptions.length > 2 || cat) ? (
            <Select
              ariaLabel="Category"
              value={cat}
              onChange={(value) => write({ cat: value })}
              options={catOptions}
            />
          ) : null}
          <Select
            ariaLabel="Pricing"
            value={pricing}
            onChange={(value) => write({ price: value })}
            options={pricingOptions}
          />
          <Select
            ariaLabel="Verdict"
            value={verdict}
            onChange={(value) =>
              write({
                recommended: value === "recommended" ? "1" : null,
                approved: value === "approved" ? "1" : null,
              })
            }
            options={verdictOptions}
          />
          <Select
            id="sort"
            ariaLabel="Sort"
            value={sort}
            onChange={(value) => setSort(value as Sort)}
            options={SORTS.map((s) => ({
              ...s,
              label: `Sort: ${s.value === "verdict" && searching ? "Best match" : s.label}`,
            }))}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="label text-mute">
          {filtered.length} {filtered.length === 1 ? "tool" : "tools"}
          {groupName ? ` · ${groupName}` : ""}
        </p>
        {lowHidden ? (
          <button
            type="button"
            onClick={() => write({ low: "1" })}
            className="label text-mute underline-offset-2 hover:text-accent hover:underline"
          >
            +{lowHidden} rated low
          </button>
        ) : null}
        {showLow ? (
          <button
            type="button"
            onClick={() => write({ low: null })}
            className="label text-accent underline-offset-2 hover:underline"
          >
            Hide low-rated
          </button>
        ) : null}
        {hasFilter ? (
          <a href="/tools" className="label text-accent hover:underline">
            Clear
          </a>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5 rounded-full border border-hair p-0.5">
          {VIEWS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={view === item.value}
              onClick={() => write({ view: item.value === "rows" ? null : item.value })}
              className="label rounded-full px-2.5 py-1 transition-colors"
              style={
                view === item.value
                  ? { background: "var(--accent)", color: "var(--on-accent)" }
                  : { color: "var(--text-mute)" }
              }
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 && areaResources.length === 0 ? (
        <div className="surface mt-5 p-8 text-center">
          <p className="display text-xl">No matches.</p>
          <a
            href="/tools"
            className="label mt-5 inline-block rounded-full px-4 py-2.5"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            Clear filters
          </a>
        </div>
      ) : (
        <>
          {filtered.length ? (
            <>
              {view === "cards" ? (
                <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {filtered.slice(0, limit).map((tool) => (
                    <ToolCard key={tool.slug} tool={tool} />
                  ))}
                </div>
              ) : (
                <div className="surface mt-5 overflow-hidden">
                  {filtered.slice(0, limit).map((tool) => (
                    <ToolRow key={tool.slug} tool={tool} />
                  ))}
                </div>
              )}
              {filtered.length > limit ? (
                <div className="mt-8 flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLimit((value) => value + page)}
                    className="rounded-full px-5 py-2.5 text-sm transition-opacity hover:opacity-85"
                    style={{ background: "var(--accent)", color: "var(--on-accent)" }}
                  >
                    Load {Math.min(page, filtered.length - limit)} more
                  </button>
                  <p className="label text-mute">
                    Showing {limit} of {filtered.length}
                  </p>
                </div>
              ) : null}
            </>
          ) : null}

          {areaResources.length ? (
            <div className="mt-8 border-t border-hair pt-6">
              <p className="label mb-3 text-mute">Resources · {groupName}</p>
              <div className="grid gap-x-8 gap-y-1 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
                {areaResources.map((resource) => (
                  <CompactRow
                    key={resource.slug}
                    href={`/resources/${resource.slug}`}
                    name={resource.name}
                    descriptor={resource.resourceType}
                    recommended={resource.recommended}
                    approved={resource.approved}
                    icon={resource.icon}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
