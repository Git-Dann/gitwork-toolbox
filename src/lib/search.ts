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
 * Split a typed query into terms, on exactly the characters the build splits records
 * on. The two have to agree or they can never meet: the indexed text holds no hyphens
 * or slashes, so while this kept them "one-time", "copy-paste", "open-source",
 * "design-to-code", "built-in" and "shadcn/ui" every one returned nothing.
 *
 * Splitting a hyphen is also the behaviour you want on its own terms — "copy-paste"
 * becomes copy AND paste, which finds the row whether or not it wrote the hyphen.
 *
 * Dots and plus signs survive inside a term, so "next.js" and "c++" stay whole; a
 * trailing dot is sentence punctuation and is dropped.
 */
const SEPARATOR = /[^a-z0-9+#.]+/;

export function parseQuery(query: string): Term[] {
  return query
    .toLowerCase()
    .split(SEPARATOR)
    .map((token) => token.replace(/^\.+/, "").replace(/\.+$/, ""))
    .filter(Boolean)
    .map((raw) => ({ raw, variants: variantsOf(raw) }));
}

/**
 * Below this length a term must start a word rather than appear anywhere inside
 * one. Plain substring makes the most common search here — "ui" — useless, as it
 * hits inside build, builder, guide, suite, liquid and requires. Matching the
 * start of a word rules all of those out, since none of them begins "ui".
 *
 * It has to be the start of a word and not the whole word, or nobody can type:
 * searching is incremental, and a whole-word rule means "figma" passes through
 * "fig" matching nothing, so the palette blanks on the third keystroke and comes
 * back on the fourth.
 */
const WORD_START_BELOW = 4;

/**
 * True when every term appears somewhere in the text, in any order.
 *
 * The length test is on each variant rather than on the term, because stripping a
 * plural shortens it: "ches" is four characters but its variant "che" is three,
 * and taking the substring path with that would match "cache".
 */
export function matchesTerms(haystack: string, terms: Term[]): boolean {
  if (!terms.length) return true;
  const hay = haystack.toLowerCase();
  let words: string[] | null = null;
  const hit = (variant: string) => {
    if (variant.length >= WORD_START_BELOW) return hay.includes(variant);
    words ??= hay.split(/[^a-z0-9+#]+/).filter(Boolean);
    return words.some((word) => word.startsWith(variant));
  };
  return terms.every((term) => term.variants.some(hit));
}

/**
 * Relevance for the ranked surfaces. 0 means no match at all, so a caller can
 * filter and sort on this one number. A name that carries the whole query beats
 * a name that carries part of it, which beats a hit in the category, which
 * beats a hit in the body text.
 */
/**
 * Order for a list that is being searched. Without this the tools page filtered on the
 * query and then sorted by verdict, so searching "figma" put Flaude first and Figma
 * second — the thing you named losing to the thing we rated higher.
 */
export function byRelevance<T>(
  fields: (item: T) => { name: string; meta?: string; blurb?: string },
  terms: Term[],
) {
  const cache = new Map<T, number>();
  const score = (item: T) => {
    let value = cache.get(item);
    if (value === undefined) {
      value = scoreTerms(fields(item), terms);
      cache.set(item, value);
    }
    return value;
  };
  return (a: T, b: T) => score(b) - score(a);
}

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
