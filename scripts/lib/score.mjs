/**
 * Scoring and auto-rejection for the discovery queue.
 *
 * The queue reached 1,020 pending because every candidate looked alike to the portal:
 * the stored `signal` ran 1 to 4 with a median of 1, and /admin rendered the first 60 in
 * stored order. So the same four-month-old rows were shown every visit while four months
 * of later finds sat below, never once displayed.
 *
 * This file is deliberately pure — it takes a proposal and returns a verdict, fetching
 * nothing. That is what lets it be run over the 1,335 records already on disk to see what
 * it would do before it decides anything.
 */

const YEAR = 365 * 24 * 60 * 60 * 1000;

/**
 * How much a source has earned. Toolfolio is 46% of the queue and is a directory of
 * directories — the exact low-signal input this site exists to filter — so a row needs to
 * be good on its own merits to survive it. Show HN and GitHub carry a person or a star
 * count behind them.
 */
const SOURCE_WEIGHT = {
  "show-hn": 14,
  github: 12,
  "skills-sh": 8,
  designengineer: 8,
  releases: 16,
  awesome: 10,
  workbook: 4,
  toolfolio: 0,
};

/** Words that say a thing is for the work this studio actually does. */
const RELEVANT =
  /\b(react|next\.?js|svelte|vue|tailwind|css|typescript|component|ui|ux|design|figma|animation|motion|prototyp|front[- ]?end|web|accessibility|a11y|agent|mcp|claude|prompt|llm|copilot|cursor|deploy|vercel|api|dashboard|landing|icon|font|typography|colou?r|screenshot|browser|playwright|test)\b/i;

/** Words that mean it is not for us, however good it is. */
const IRRELEVANT =
  /\b(crypto|blockchain|web3|nft|token|casino|betting|forex|dropship|mlm|adult|dating|pharma|essay writer|term paper)\b/i;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Reasons to drop a candidate without a person reading it. Each one is a fact that was
 * already fetched, not a judgement — a 404 is a 404. A bot check is NOT one of these:
 * being blocked says nothing about quality, and those stay for a human.
 */
export function autoReject(proposal, { knownHosts = new Set(), now = Date.now() } = {}) {
  const evidence = proposal.evidence ?? {};
  const repo = proposal.repo ?? null;

  if (knownHosts.has(normaliseHost(proposal.host))) {
    return "already listed";
  }
  if (evidence.status === 404 || evidence.status === 410) {
    return `dead (HTTP ${evidence.status})`;
  }
  if (!evidence.reachable && !evidence.blocked) {
    return evidence.status ? `unreachable (HTTP ${evidence.status})` : "unreachable";
  }
  if (repo?.status === 404) {
    return "repository gone";
  }
  if (repo?.archived) {
    return "repository archived";
  }
  if (repo?.pushedAt && now - Date.parse(repo.pushedAt) > 2 * YEAR) {
    return `repository untouched since ${repo.pushedAt.slice(0, 10)}`;
  }
  const text = `${evidence.title} ${evidence.description} ${proposal.name ?? ""}`;
  if (IRRELEVANT.test(text)) {
    return "not our line of work";
  }
  return null;
}

/**
 * 0–100, and the parts are returned alongside so a low score can be argued with rather
 * than just obeyed. Nothing here is a guess about quality: every component is a fact the
 * assessor already recorded.
 */
export function score(proposal, { now = Date.now() } = {}) {
  const evidence = proposal.evidence ?? {};
  const repo = proposal.repo ?? null;
  const parts = {};

  // Does it load, and did it say anything? A page that answers 200 with no title is a
  // parked domain or a JS shell, and either way nobody can read it.
  parts.reachable = evidence.reachable ? 10 : 0;
  parts.describes = evidence.description?.length > 40 ? 8 : evidence.title ? 3 : 0;

  // Repo health, where there is a repo. Stars are log-scaled because the difference
  // between 20 and 200 matters and the difference between 20k and 40k does not.
  if (repo?.status === 200) {
    parts.stars = clamp(Math.log10(Math.max(repo.stars ?? 0, 1)) * 7, 0, 25);
    if (repo.pushedAt) {
      const age = (now - Date.parse(repo.pushedAt)) / YEAR;
      parts.recency = age < 0.25 ? 22 : age < 0.5 ? 16 : age < 1 ? 9 : age < 2 ? 3 : 0;
    }
    parts.licence = repo.licence ? 8 : 0;
  } else {
    // No repo is not a mark against a hosted product, but it does mean one fewer way to
    // check it, so the ceiling is lower rather than the score being punished.
    parts.licence = evidence.licence ? 5 : 0;
  }

  // Did it publish what it costs? The house rule is real figures or none, and a product
  // that states its pricing is one we can write up without guessing.
  parts.pricing = evidence.figures?.length ? 10 : evidence.mentionsFree ? 5 : 0;
  parts.openSource = evidence.openSource ? 6 : 0;

  // Adoption, where we could confirm it. This was the queue's blindest spot: a library
  // whose homepage is its own domain earned no repo points, so Material UI at 62 million
  // installs a month ranked below Show HN posts from that week with no users at all.
  // Log-scaled, because 1k against 10k matters and 10M against 60M does not.
  if (proposal.npm?.monthly) {
    // Scaled from a floor of 1,000 a month rather than from zero. Plain log scaling gave
    // a package on 4,700 downloads 22 points of a possible 30 — nearly level with one on
    // 14 million — and under about a thousand you are looking at the author's own CI
    // rather than anybody using it.
    parts.adoption = clamp((Math.log10(proposal.npm.monthly) - 3) * 7.5, 0, 30);
  }

  parts.source = SOURCE_WEIGHT[proposal.discoveredVia] ?? 4;

  const text = `${evidence.title ?? ""} ${evidence.description ?? ""} ${evidence.body ?? ""} ${proposal.name ?? ""}`;
  parts.relevance = RELEVANT.test(text) ? 12 : 0;

  // A bot check hides everything above, so it cannot be scored on its merits. Mark it
  // rather than rank it low, so these surface as a group for someone to open by hand.
  if (evidence.blocked) parts.blocked = -15;

  const total = clamp(
    Math.round(Object.values(parts).reduce((sum, value) => sum + value, 0)),
    0,
    100,
  );
  return { total, parts };
}

export const normaliseHost = (host) => String(host ?? "").replace(/^www\./, "").toLowerCase();

/** The hosts already on the site, so the queue stops re-offering them. */
export function listedHosts({ tools = [], resources = [], starters = [] }) {
  const hosts = new Set();
  for (const item of [...tools, ...resources, ...starters]) {
    for (const url of [item.website, item.link]) {
      if (!url) continue;
      try {
        hosts.add(normaliseHost(new URL(url).hostname));
      } catch {
        /* a malformed URL in the data is not this file's problem to report */
      }
    }
  }
  return hosts;
}
