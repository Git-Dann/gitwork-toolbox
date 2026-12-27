/**
 * Pipe 5 — re-verification.
 *
 * Discovery keeps the shelf growing; nothing until now kept it true. Every entry here was
 * read once, on the day it was added, and then never looked at again — so a tool that has
 * since been acquired, abandoned, relicensed or simply switched off still reads as live.
 * We have already caught two by hand: Cult UI advertising "maintained full time" with its
 * last commit seven weeks earlier, and Craftwork reselling two libraries that are free and
 * MIT at source.
 *
 * This re-reads what we listed and reports where the record and the world disagree. It
 * changes no entry: a drifted listing needs rewriting by someone who can read the new
 * page, not a field patched by a regex.
 *
 *   node scripts/reverify.mjs                 # everything
 *   node scripts/reverify.mjs --limit=40      # a slice, oldest-checked first
 *   node scripts/reverify.mjs --concurrency=6
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { readProduct, readRepo, pooled } from "./lib/probe.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value = "true"] = arg.replace(/^--/, "").split("=");
    return [key, value];
  }),
);

const read = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;

const YEAR = 365 * 24 * 60 * 60 * 1000;

/**
 * github.com paths that are GitHub itself rather than somebody's repository. Without this
 * the owner/repo regex reads github.com/features/copilot as the repo "features/copilot",
 * gets a 404 from the API and reports GitHub Copilot as deleted.
 */
const NOT_A_REPO = new Set([
  "features", "about", "pricing", "enterprise", "marketplace", "topics", "collections",
  "sponsors", "orgs", "settings", "explore", "trending", "security", "readme", "apps",
  "customer-stories", "solutions", "resources", "site", "login", "join", "new",
]);
const HEALTH_PATH = "data/health.json";

const tools = read("src/data/generated/tools.json", []);
const resources = read("src/data/generated/resources.json", []);
const previous = read(HEALTH_PATH, { checked: {}, entries: [] });

const subjects = [
  ...tools.map((tool) => ({
    kind: "tool",
    slug: tool.slug,
    name: tool.name,
    url: tool.website,
    recordedLicence: licenceIn(tool.priceDetail, tool.notes),
  })),
  ...resources.map((resource) => ({
    kind: "resource",
    slug: resource.slug,
    name: resource.name,
    url: resource.link,
    recordedLicence: licenceIn(resource.cost, resource.notes),
  })),
].filter((subject) => subject.url);

/** What we claimed about the licence, so a change can be noticed rather than assumed. */
function licenceIn(text, notes) {
  const haystack = `${text ?? ""} ${(notes ?? []).join(" ")}`;
  return /\b(MIT|Apache[- ]2(?:\.0)?|AGPL|GPL|MPL[- ]2\.0|BSD)\b/i.exec(haystack)?.[1] ?? null;
}

// Oldest-checked first, so a --limit run always advances the whole shelf rather than
// re-reading the same head of the list every time.
subjects.sort(
  (a, b) => (previous.checked[a.slug] ?? "").localeCompare(previous.checked[b.slug] ?? ""),
);
const batch = args.limit ? subjects.slice(0, Number(args.limit)) : subjects;

console.log(`re-reading ${batch.length} of ${subjects.length} listed entries…`);

let done = 0;
const results = await pooled(
  batch,
  async (subject) => {
    const findings = [];
    const evidence = await readProduct(subject.url);

    if (evidence.status === 404 || evidence.status === 410) {
      findings.push({ level: "dead", note: `returns HTTP ${evidence.status}` });
    } else if (typeof evidence.status !== "number") {
      // A timeout or a socket error is this run failing, not the site being gone. Calling
      // those dead would put a false death notice against a live tool, and one of those
      // is enough for nobody to trust the report again.
      findings.push({ level: "unchecked", note: `could not be reached this run (${evidence.status})` });
    } else if (!evidence.reachable && !evidence.blocked) {
      findings.push({ level: "dead", note: `returns HTTP ${evidence.status}` });
    }

    const match = /github\.com\/([\w.-]+)\/([\w.-]+)/.exec(subject.url);
    let repo = null;
    if (match && !NOT_A_REPO.has(match[1].toLowerCase())) {
      repo = await readRepo(match[1], match[2].replace(/\.git$/, ""));
      if (repo.status === 404) {
        findings.push({ level: "dead", note: "repository no longer exists" });
      } else if (repo.status === 200) {
        if (repo.archived) {
          findings.push({ level: "stale", note: "repository is archived" });
        } else if (repo.pushedAt && Date.now() - Date.parse(repo.pushedAt) > YEAR) {
          findings.push({
            level: "stale",
            note: `no commit since ${repo.pushedAt.slice(0, 10)}`,
          });
        }
        if (
          subject.recordedLicence &&
          repo.licence &&
          !repo.licence.toLowerCase().startsWith(subject.recordedLicence.toLowerCase().slice(0, 3))
        ) {
          findings.push({
            level: "drift",
            note: `we recorded ${subject.recordedLicence}, the repo now says ${repo.licence}`,
          });
        }
      }
    }

    // A title that no longer mentions the product is the usual shape of an acquisition or
    // a pivot — the domain still resolves, but to something else entirely.
    // Both sides flattened the same way, or punctuation alone raises a flag: "shadcn/ui"
    // against a title reading "shadcn/ui" failed on the slash. Any substantial word of
    // the name appearing is enough — "Google Stitch" is still Stitch when the title drops
    // the Google. Only when none of them survives has the page become something else.
    const flat = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const title = flat(evidence.title ?? "");
    const words = subject.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 3);
    if (evidence.reachable && title && words.length && !words.some((w) => title.includes(w))) {
      findings.push({
        level: "check",
        note: `page title is now "${evidence.title.slice(0, 70)}"`,
      });
    }

    done += 1;
    if (done % 25 === 0) console.log(`  … ${done}/${batch.length}`);

    return {
      kind: subject.kind,
      slug: subject.slug,
      name: subject.name,
      url: subject.url,
      checkedAt: new Date().toISOString(),
      status: evidence.status ?? null,
      blocked: Boolean(evidence.blocked),
      findings,
    };
  },
  Number(args.concurrency ?? 6),
);

// Carry forward anything this run did not look at, so the file is always the whole shelf.
const bySlug = new Map(previous.entries.map((entry) => [entry.slug, entry]));
for (const result of results) bySlug.set(result.slug, result);

const checked = { ...previous.checked };
for (const result of results) checked[result.slug] = result.checkedAt;

const entries = [...bySlug.values()].filter((entry) => entry.findings.length);
writeFileSync(
  HEALTH_PATH,
  `${JSON.stringify(
    {
      $comment:
        "Where a listed entry and the live world disagree. Written by scripts/reverify.mjs; nothing here changes an entry, it only says which ones need rereading.",
      generatedAt: new Date().toISOString(),
      checked,
      entries,
    },
    null,
    2,
  )}\n`,
);

const count = (level) =>
  entries.filter((entry) => entry.findings.some((finding) => finding.level === level)).length;

console.log(`\nre-read ${results.length}`);
console.log(`  dead   ${count("dead")}`);
console.log(`  stale  ${count("stale")}`);
console.log(`  drift  ${count("drift")}`);
console.log(`  check  ${count("check")}`);
console.log(`  unchecked (transport failure, retried next run)  ${count("unchecked")}`);
console.log(`  blocked by a bot check, so unverified: ${results.filter((r) => r.blocked).length}`);
for (const entry of entries.filter((e) => e.findings.some((f) => f.level === "dead")).slice(0, 10)) {
  console.log(`    DEAD  ${entry.name} — ${entry.findings.map((f) => f.note).join("; ")}`);
}
console.log(`\n→ ${HEALTH_PATH} (${entries.length} entries with something to look at)`);
