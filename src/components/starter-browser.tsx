"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { StarterCard, StarterRow } from "@/components/cards";
import { SearchField, Select, useFilterWriter } from "@/components/filter-ui";
import { byRelevance, matchesTerms, parseQuery } from "@/lib/search";
import type { StarterListItem, Tag } from "@/lib/types";

const PAGE = 36;

/** A row is a fifth the height of a card, so the list view earns a bigger page. */
const ROWS_PAGE = 60;

const VIEWS = [
  { value: "rows", label: "List" },
  { value: "cards", label: "Cards" },
] as const;

const TYPE_LABEL: Record<string, string> = {
  PROMPT: "Prompts",
  SKILL: "Skills",
  KIT: "Kits",
  COLLECTION: "Collections",
  PLUGIN: "Plugins",
};

/**
 * Every control sits above the grid: search, then type, topic and verdict as dropdowns.
 * All of it round-trips through the URL. Options are counted against the filters already
 * applied and an option that would empty the grid is not offered — with 150 topics that
 * matters, which is why they could never have worked as a rail.
 */
export function StarterBrowser({
  starters,
  tags,
}: {
  starters: StarterListItem[];
  tags: Tag[];
}) {
  const params = useSearchParams();
  const router = useRouter();
  const write = useFilterWriter("/starters");

  const type = params.get("type") ?? "";
  const tag = params.get("tag") ?? "";
  const recommendedOnly = params.get("recommended") === "1";
  const featuredOnly = params.get("featured") === "1";
  const view = params.get("view") === "cards" ? "cards" : "rows";

  const [query, setQuery] = useState(params.get("q") ?? "");
  const page = view === "cards" ? PAGE : ROWS_PAGE;
  const [limit, setLimit] = useState(page);
  const lastWritten = useRef<string | null>(null);

  useEffect(() => {
    const next = new URLSearchParams(params.toString());
    if (query.trim()) next.set("q", query.trim());
    else next.delete("q");
    const search = next.toString();
    if (search === params.toString() || search === lastWritten.current) return;
    lastWritten.current = search;
    window.history.replaceState(null, "", search ? `/starters?${search}` : "/starters");
  }, [query, params]);

  useEffect(() => {
    const incoming = params.get("q") ?? "";
    setQuery((current) => (current === incoming ? current : incoming));
  }, [params]);

  useEffect(() => setLimit(page), [query, type, tag, recommendedOnly, featuredOnly, page]);

  const filtered = useMemo(() => {
    const terms = parseQuery(query);
    const relevance = terms.length
      ? byRelevance<StarterListItem>(
          (starter) => ({ name: starter.name, meta: starter.typeLabel, blurb: starter.summary }),
          terms,
        )
      : null;
    const rows = starters.filter((starter) => {
      if (type && starter.type !== type) return false;
      if (tag && !starter.tags.includes(tag)) return false;
      if (recommendedOnly && !starter.recommended) return false;
      if (featuredOnly && !starter.featured) return false;
      return matchesTerms(
        `${starter.name} ${starter.summary} ${starter.tags.join(" ")}`,
        terms,
      );
    });
    return relevance ? [...rows].sort(relevance) : rows;
  }, [starters, query, type, tag, recommendedOnly, featuredOnly]);

  const labelFor = (value: string) => tags.find((item) => item.tag === value)?.label ?? value;

  // Only topics present in what is currently selected, counted within it, so picking one
  // can never land on an empty grid. Alphabetical, because a 150-option list is scanned
  // and typed at rather than read top to bottom.
  const topicOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const starter of starters) {
      if (type && starter.type !== type) continue;
      if (recommendedOnly && !starter.recommended) continue;
      if (featuredOnly && !starter.featured) continue;
      for (const item of starter.tags) {
        if (item === "prompt-library") continue;
        counts.set(item, (counts.get(item) ?? 0) + 1);
      }
    }
    const options = [...counts.entries()]
      .map(([value, count]) => ({ value, label: `${labelFor(value)} (${count})` }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [
      { value: "", label: counts.size ? `All topics (${counts.size})` : "All topics" },
      // A topic arriving from an old link stays selected rather than silently resetting.
      ...(tag && !counts.has(tag) ? [{ value: tag, label: `${labelFor(tag)} (0)` }] : []),
      ...options,
    ];
  }, [starters, tags, type, recommendedOnly, featuredOnly, tag]);

  const typeOptions = useMemo(() => {
    const count = (t: string) =>
      starters.filter(
        (s) =>
          (!t || s.type === t) &&
          (!tag || s.tags.includes(tag)) &&
          (!recommendedOnly || s.recommended) &&
          (!featuredOnly || s.featured),
      ).length;
    const options = Object.entries(TYPE_LABEL)
      .map(([value, label]) => ({ value, label, n: count(value) }))
      .filter((o) => o.n > 0 || type === o.value)
      .map((o) => ({ value: o.value, label: `${o.label} (${o.n})` }));
    return [{ value: "", label: `All types (${count("")})` }, ...options];
  }, [starters, type, tag, recommendedOnly, featuredOnly]);

  const verdictOptions = useMemo(() => {
    const inCtx = starters.filter(
      (s) => (!type || s.type === type) && (!tag || s.tags.includes(tag)),
    );
    const rec = inCtx.filter((s) => s.recommended).length;
    return [
      { value: "", label: `Any verdict (${inCtx.length})` },
      ...(rec > 0 || recommendedOnly ? [{ value: "recommended", label: `Recommended (${rec})` }] : []),
    ];
  }, [starters, type, tag, recommendedOnly]);

  // Switching type drops a topic that does not exist inside it, so the grid cannot empty.
  const selectType = (value: string) => {
    const keepTag =
      tag && (!value || starters.some((s) => s.type === value && s.tags.includes(tag))) ? tag : null;
    write({ type: value, tag: keepTag });
  };

  // The URL is the source of truth — the counts read these back out of it, so this goes
  // through the router rather than a bare history.replaceState.
  const selectTopic = (value: string) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set("tag", value);
    else next.delete("tag");
    const search = next.toString();
    lastWritten.current = search;
    router.replace(search ? `/starters?${search}` : "/starters", { scroll: false });
  };


  return (
    <div>
      <div className="flex flex-col gap-3">
        <SearchField value={query} onChange={setQuery} placeholder="Search starters…" />
        <div className="flex flex-wrap gap-2">
          <Select
            ariaLabel="Type"
            value={type}
            onChange={selectType}
            options={typeOptions}
          />
          <Select
            id="topic"
            ariaLabel="Topic"
            value={tag}
            onChange={selectTopic}
            options={topicOptions}
          />
          <Select
            ariaLabel="Verdict"
            value={recommendedOnly ? "recommended" : ""}
            onChange={(value) => write({ recommended: value ? "1" : null })}
            options={verdictOptions}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="label text-mute">
          {filtered.length} {filtered.length === 1 ? "starter" : "starters"}
        </p>
        {type || tag || recommendedOnly || query.trim() ? (
          <a href="/starters" className="label text-accent hover:underline">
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

      {filtered.length === 0 ? (
        <div className="surface mt-5 p-8 text-center">
          <p className="display text-xl">No matches.</p>
          <a
            href="/starters"
            className="label mt-5 inline-block rounded-full px-4 py-2.5"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
          >
            Clear filters
          </a>
        </div>
      ) : (
        <>
          {view === "cards" ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {filtered.slice(0, limit).map((starter) => (
                <StarterCard key={starter.slug} starter={starter} />
              ))}
            </div>
          ) : (
            <div className="surface mt-5 overflow-hidden">
              {filtered.slice(0, limit).map((starter) => (
                <StarterRow key={starter.slug} starter={starter} />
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
      )}
    </div>
  );
}
