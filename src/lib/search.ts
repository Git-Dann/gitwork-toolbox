/**
 * Shared query matching for every search box on the site.
 *
 * Two things were wrong with matching the raw query as one substring. Word
 * order mattered, so "library ui" found nothing that "ui library" found. And
 * the site's own vocabulary is relentlessly plural — categories read "component
 * libraries", "app builders", "icons" — so a search for "ui library" matched one
 * row out of 309, because only a tool whose name happens to contain the literal
 * string "SwiftUI library" could satisfy it.
 *
 * So: split the query into terms, require every term somewhere in the record in
 * any order, and match each term across a singular/plural pair. No stemmer and
 * no dependency — the index is under a thousand rows and runs in the browser.
 */

export type Term = { raw: string; variants: string[] };

/**
 * Singular and plural forms of one term. Deliberately crude, and careful not to
 * mangle the short all-consonant names this list is full of: "css" and "ios"
 * must not become "cs" and "io", so a trailing -s is only stripped from a word
 * long enough to be a real plural and not already ending in -ss.
 */
function variantsOf(term: string): string[] {
  const out = [term];
  if (term.length > 3 && term.endsWith("ies")) out.push(`${term.slice(0, -3)}y`);
  else if (term.length > 2 && term.endsWith("y")) out.push(`${term.slice(0, -1)}ies`);
  if (!term.endsWith("s")) out.push(`${term}s`);
  else if (term.length > 3 && !term.endsWith("ss")) out.push(term.slice(0, -1));
  return out;
}

/**
 * Split a typed query into terms. Punctuation is trimmed from each end but kept
 * inside a word, so "next.js", "c++" and "shadcn/ui" survive as single terms
 * while a stray slash or comma drops out.
 */
export function parseQuery(query: string): Term[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^[^a-z0-9]+/, "").replace(/[^a-z0-9+#]+$/, ""))
    .filter(Boolean)
    .map((raw) => ({ raw, variants: variantsOf(raw) }));
}

/**
 * Below this length a term has to match a whole word rather than appear inside
 * one. Without it the most common search on this site — "ui" — is useless,
 * because it hits inside build, builder, guide, suite, liquid and requires, and
 * silently drags in rows that have nothing to do with UI.
 */
const WHOLE_WORD_BELOW = 4;

/** True when every term appears somewhere in the text, in any order. */
export function matchesTerms(haystack: string, terms: Term[]): boolean {
  if (!terms.length) return true;
  const hay = haystack.toLowerCase();
  let words: Set<string> | null = null;
  return terms.every((term) => {
    if (term.raw.length >= WHOLE_WORD_BELOW) {
      return term.variants.some((variant) => hay.includes(variant));
    }
    words ??= new Set(hay.split(/[^a-z0-9+#]+/));
    return term.variants.some((variant) => words?.has(variant));
  });
}

/**
 * Relevance for the ranked surfaces. 0 means no match at all, so a caller can
 * filter and sort on this one number. A name that carries the whole query beats
 * a name that carries part of it, which beats a hit in the category, which
 * beats a hit in the body text.
 */
export function scoreTerms(
  fields: { name: string; meta?: string; blurb?: string },
  terms: Term[],
): number {
  if (!terms.length) return 1;
  const name = fields.name.toLowerCase();
  const meta = (fields.meta ?? "").toLowerCase();
  const blurb = (fields.blurb ?? "").toLowerCase();

  if (!matchesTerms(`${name} ${meta} ${blurb}`, terms)) return 0;

  const phrase = terms.map((term) => term.raw).join(" ");
  if (name === phrase) return 100;
  if (name.startsWith(phrase)) return 85;
  if (matchesTerms(name, terms)) return 70;
  if (matchesTerms(`${name} ${meta}`, terms)) return 40;

  // Matched through the body text. Rank by how much of the query the name
  // carries anyway, so a partial name hit still outranks a pure blurb hit.
  const inName = terms.filter((term) => matchesTerms(name, [term])).length;
  return 20 + inName;
}
