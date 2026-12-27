/**
 * Pipe 3.5 — triage.
 *
 * Scores every pending proposal and drops the ones there is no point a person opening.
 * Discovery was never the bottleneck: the sweep has found 60 a week for months and 69% of
 * everything on the site came through it. The queue stalled at 1,020 because nothing
 * ranked them, so /admin showed the oldest 60 for ever.
 *
 * Rejections here are facts, not opinions — a 404, an archived repo, a host already on
 * the site. Anything that needs judgement stays pending with a score against it.
 *
 *   node scripts/triage.mjs            # score and auto-reject
 *   node scripts/triage.mjs --dry      # report what it would do, write nothing
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { score, autoReject, listedHosts } from "./lib/score.mjs";
import { readNpmByHost, pooled } from "./lib/probe.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value = "true"] = arg.replace(/^--/, "").split("=");
    return [key, value];
  }),
);

const read = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;

const proposals = read("data/proposals.json", { entries: [] });
const known = listedHosts({
  tools: read("src/data/generated/tools.json", []),
  resources: read("src/data/generated/resources.json", []),
  starters: read("src/data/generated/starters.json", []),
});

let rejected = 0;
let scored = 0;
const reasons = {};

/**
 * Look up adoption before scoring, but only for the head of the queue — one search per
 * candidate across 863 of them is a lot of requests for rows nobody will reach. The head
 * is where the ranking has to be right.
 */
const ENRICH = Number(args.enrich ?? 200);

const pendingNow = proposals.entries.filter((entry) => (entry.status ?? "pending") === "pending");
const provisional = [...pendingNow]
  .sort((a, b) => score(b).total - score(a).total)
  .slice(0, ENRICH)
  .filter((entry) => entry.npm === undefined);

if (provisional.length) {
  console.log(`looking up adoption for the top ${provisional.length}…`);
  await pooled(
    provisional,
    async (entry) => {
      // null is a real answer — "no package owns this host" — and storing it stops the
      // lookup repeating every week for the same row.
      entry.npm = await readNpmByHost(entry.name, entry.host);
    },
    6,
  );
}

for (const proposal of proposals.entries) {
  if ((proposal.status ?? "pending") !== "pending") continue;

  const verdict = autoReject(proposal, { knownHosts: known });
  if (verdict) {
    proposal.status = "rejected";
    proposal.rejectedReason = verdict;
    proposal.decidedAt = new Date().toISOString();
    proposal.decidedBy = "triage";
    const bucket = verdict.replace(/\(HTTP \d+\)/, "(HTTP …)").replace(/since .*/, "since …");
    reasons[bucket] = (reasons[bucket] ?? 0) + 1;
    rejected += 1;
    continue;
  }

  const result = score(proposal);
  proposal.score = result.total;
  proposal.scoreParts = result.parts;
  scored += 1;
}

const pending = proposals.entries.filter((entry) => (entry.status ?? "pending") === "pending");
pending.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

console.log(`auto-rejected ${rejected}`);
for (const [reason, count] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${reason}`);
}
console.log(`scored ${scored} — ${pending.length} still pending`);
if (pending.length) {
  const totals = pending.map((entry) => entry.score ?? 0);
  console.log(
    `  best ${totals[0]}, median ${totals[Math.floor(totals.length / 2)]}, worst ${totals[totals.length - 1]}`,
  );
  console.log("  top of the queue now:");
  for (const entry of pending.slice(0, 5)) {
    console.log(`    ${String(entry.score).padStart(3)}  ${entry.name} — ${entry.host}`);
  }
}

if (args.dry) {
  console.log("\n--dry: nothing written");
} else {
  writeFileSync("data/proposals.json", `${JSON.stringify(proposals, null, 2)}\n`);
  console.log("\n→ data/proposals.json");
}
