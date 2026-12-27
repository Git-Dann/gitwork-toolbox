/**
 * Pipe 6 — drafting.
 *
 * Writes new starter prompts for the gaps the catalogue itself reveals, measures each one
 * against the published corpus, and keeps only the drafts that clear it. Nothing it writes
 * is published: drafts land in data/drafts.json and the workflow opens a pull request, so
 * a person still decides.
 *
 * The gate is the point. A generator with no gate produces volume, and volume is the thing
 * this site was built against — it shipped with 684 unassessed rows and deleted them.
 * Floors come from the 245 published starters with gradeable steps, so the bar moves with
 * the corpus instead of with anyone's opinion on the day.
 *
 *   node scripts/draft-starters.mjs --gaps        # report the gaps, write nothing, no API
 *   node scripts/draft-starters.mjs --count=5     # draft five
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { passes, measure } from "./lib/prompt-quality.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value = "true"] = arg.replace(/^--/, "").split("=");
    return [key, value];
  }),
);

const read = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;

const tools = read("src/data/generated/tools.json", []);
const starters = read("src/data/generated/starters.json", []).filter((s) => !s.private);

/**
 * Where the catalogue is lopsided: an area we have researched heavily in tools but have
 * written little for. Those are the gaps worth filling, and they come out of the data
 * rather than out of a list someone wrote once and never revisited.
 */
function gaps() {
  const words = (value) =>
    String(value ?? "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 3);

  const starterVocab = starters.flatMap((starter) => [
    ...words(starter.name),
    ...words(starter.summary),
    ...(starter.tags ?? []).flatMap(words),
    ...(starter.keywords ?? []).flatMap(words),
  ]);
  const counted = new Map();
  for (const word of starterVocab) counted.set(word, (counted.get(word) ?? 0) + 1);

  const byCategory = new Map();
  for (const tool of tools) {
    const entry = byCategory.get(tool.category) ?? { tools: 0, cover: 0 };
    entry.tools += 1;
    byCategory.set(tool.category, entry);
  }
  for (const [category, entry] of byCategory) {
    const terms = words(category.split(" / ")[1] ?? category);
    entry.cover = terms.reduce((sum, term) => sum + (counted.get(term) ?? 0), 0);
    entry.ratio = entry.cover / entry.tools;
  }

  // Eight tools, not four. Below that the ranking is noise: a four-tool category reached
  // the top only because the second half of its name happens to be a rare word in starter
  // summaries, not because anything is missing. Eight means the research is real.
  return [...byCategory]
    .filter(([, entry]) => entry.tools >= 8)
    .sort((a, b) => a[1].ratio - b[1].ratio)
    .map(([category, entry]) => ({ category, tools: entry.tools, starterMentions: entry.cover }));
}

const found = gaps();

if (args.gaps) {
  console.log("Areas with tools researched but little written for them:\n");
  for (const gap of found.slice(0, 15)) {
    console.log(
      `  ${String(gap.tools).padStart(3)} tools · ${String(gap.starterMentions).padStart(4)} starter mentions   ${gap.category}`,
    );
  }
  console.log(`\n${found.length} categories considered. Nothing written — --gaps is report-only.`);
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error(
    "ANTHROPIC_API_KEY is not set, so there is nothing to draft with.\n" +
      "Add it as a repository secret, or run with --gaps to see the gaps without drafting.",
  );
  process.exit(1);
}

const { default: Anthropic } = await import("@anthropic-ai/sdk");
const client = new Anthropic();

const count = Number(args.count ?? 4);
const targets = found.slice(0, count);

/**
 * The house rules, stated as constraints rather than as encouragement. The measured ones
 * are repeated here because a model told only "be specific" writes the same bland steps
 * the gate then rejects, and a rejected draft costs a whole generation.
 */
const SYSTEM = `You write prompts for a working catalogue used by developers and designers shipping client work.

A prompt here is judged on two measured properties, and anything failing them is discarded unread:

1. At least 40% of your numbered steps must name a failure mode — what goes wrong, what to avoid, what people get wrong — not just the desired outcome. "Name the decision this has to unblock, or it gets read once and changes nothing" passes. "Write a clear brief" does not.
2. Steps must average over 130 characters. A step short enough to be obvious is not worth writing.

Also required:
- At least 8 numbered steps.
- British spelling.
- No brand names, no studio names, no client names. It must be usable by anyone.
- Lead with mechanism. Say what to do and why it matters, never "in today's fast-paced world".
- Where a step has a real trade-off, say which way to go and what it costs.

Return JSON only, no prose around it:
{"name":"...","summary":"one line, under 110 characters","type":"PROMPT","tags":["two-to-four","kebab-case"],"promptText":"the full prompt, numbered steps"}`;

const drafted = [];
const rejected = [];

for (const target of targets) {
  const area = target.category;
  console.log(`drafting for: ${area}`);

  const message = await client.messages.create({
    model: "claude-opus-5-6",
    max_tokens: 16000,
    system: SYSTEM,
    thinking: { type: "adaptive" },
    output_config: { effort: "high" },
    messages: [
      {
        role: "user",
        content: `Write one prompt a developer or designer would paste into an assistant when doing work in this area: "${area}". The catalogue lists ${target.tools} tools here but almost nothing written to help someone use them well.

Make it about the judgement involved — choosing, evaluating, avoiding the predictable mistake — not about operating any particular product.`,
      },
    ],
  });

  const text = message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

  let draft;
  try {
    draft = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    rejected.push({ area, reasons: ["the model did not return parseable JSON"] });
    continue;
  }

  const verdict = passes(draft.promptText ?? "");
  if (!verdict.ok) {
    rejected.push({ area, name: draft.name, reasons: verdict.reasons });
    continue;
  }

  drafted.push({
    kind: "starter",
    name: draft.name,
    summary: draft.summary,
    type: "PROMPT",
    tags: draft.tags ?? [],
    promptText: draft.promptText,
    addedAt: new Date().toISOString(),
    addedBy: "Drafted",
    draftedFor: area,
    quality: measure(draft.promptText),
  });
}

writeFileSync(
  "data/drafts.json",
  `${JSON.stringify(
    {
      $comment:
        "Drafted prompts awaiting review. Nothing here is published — scripts/draft-starters.mjs writes this file and the workflow opens a pull request. Move an entry into data/additions.json to publish it.",
      generatedAt: new Date().toISOString(),
      entries: drafted,
    },
    null,
    2,
  )}\n`,
);

console.log(`\n${drafted.length} drafted, ${rejected.length} rejected by the gate`);
for (const draft of drafted) {
  console.log(
    `  KEEP  ${draft.name} — failure ${draft.quality.failure}, ${draft.quality.chars} chars/step, ${draft.quality.steps} steps`,
  );
}
for (const bad of rejected) {
  console.log(`  DROP  ${bad.name ?? bad.area}: ${bad.reasons.join("; ")}`);
}
console.log("\n→ data/drafts.json");
