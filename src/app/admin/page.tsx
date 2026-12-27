import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AdminEditor } from "@/components/admin-editor";
import { AdminLogin } from "@/components/admin-login";
import { ProposalQueue, type QueueItem } from "@/components/proposal-queue";
import { Container, PageHeader, Panel } from "@/components/page-shell";
import { COOKIE, authConfigured, githubConfigured, readToken } from "@/lib/admin";
// The portal is the one place that must see withheld entries — otherwise "hidden" means
// "lost", and nobody can ever unhide one.
import { allResources, allStarters, allTools, groups, resources, tools } from "@/lib/data";
import type { AdminItem } from "@/lib/types";
import proposalsJson from "@/../data/proposals.json";
import healthJson from "@/../data/health.json";
import type { HealthFile, ProposalsFile } from "@/lib/proposals";

export const metadata: Metadata = { title: "Admin" };

// Reads a cookie, so it is never prerendered.
export const dynamic = "force-dynamic";

const areaName = (slug: string) => groups.find((group) => group.slug === slug)?.name ?? slug;

const items: AdminItem[] = [
  ...allTools.map((tool) => ({
    kind: "tools" as const,
    slug: tool.slug,
    name: tool.name,
    meta: `${tool.pricing} · ${tool.category}`,
    bucket: tool.group,
    bucketLabel: areaName(tool.group),
    addedAt: tool.addedAt,
    recommended: tool.recommended,
    approved: tool.approved,
    note: tool.adminNote,
  })),
  ...allStarters.map((starter) => ({
    kind: "starters" as const,
    slug: starter.slug,
    name: starter.name,
    meta: `${starter.typeLabel} · ${starter.tags.filter((tag) => tag !== "prompt-library").slice(0, 2).join(", ")}`,
    bucket: starter.type,
    bucketLabel: starter.typeLabel,
    addedAt: starter.addedAt,
    recommended: starter.recommended,
    approved: starter.approved,
    note: starter.adminNote,
  })),
  ...allResources.map((resource) => ({
    kind: "resources" as const,
    slug: resource.slug,
    name: resource.name,
    meta: `${resource.resourceType} · ${resource.category}`,
    bucket: resource.group,
    bucketLabel: areaName(resource.group),
    addedAt: resource.addedAt,
    recommended: resource.recommended,
    approved: resource.approved,
    note: resource.adminNote,
  })),
];

/** Pending only — decided proposals stay in the file as the record of what was ruled out. */
const queue: QueueItem[] = ((proposalsJson as ProposalsFile).entries ?? [])
  .filter((entry) => entry.status === "pending")
  // Ranked by the triage score. The old key was `signal`, which ran 1 to 4 with a
  // median of 1 — it could not separate anything, so the queue showed the oldest rows
  // for ever and four months of later finds were never displayed.
  .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name))
  .map((entry) => ({
    url: entry.url,
    name: entry.name,
    score: entry.score ?? null,
    host: entry.host,
    discoveredVia: entry.discoveredVia,
    sourceCategory: entry.sourceCategory,
    claim: entry.claim,
    claimedTier: entry.claimedTier,
    title: entry.evidence.title,
    description: entry.evidence.description,
    figures: entry.evidence.figures.map((figure) => figure.figure),
    priceSource: entry.evidence.priceSource,
    mentionsFree: entry.evidence.mentionsFree,
    licence: entry.evidence.licence ?? entry.repo?.licence ?? null,
    blocked: Boolean(entry.evidence.blocked),
    stars: entry.repo?.stars,
    pushedAt: entry.repo?.pushedAt,
    archived: entry.repo?.archived,
  }));

/**
 * Where a listed entry and the live world disagree, written by scripts/reverify.mjs.
 * Dead first: a 404 on the public site is the one that needs doing today.
 */
const RANK: Record<string, number> = { dead: 0, drift: 1, stale: 2, check: 3, unchecked: 4 };
const health = ((healthJson as HealthFile).entries ?? [])
  .slice()
  .sort(
    (a, b) =>
      (RANK[a.findings[0]?.level] ?? 9) - (RANK[b.findings[0]?.level] ?? 9) ||
      a.name.localeCompare(b.name),
  );
const healthChecked = Object.keys((healthJson as HealthFile).checked ?? {}).length;

export default async function AdminPage() {
  const session = readToken((await cookies()).get(COOKIE)?.value);
  const configured = authConfigured();
  const canSave = githubConfigured();

  return (
    <>
      <PageHeader
        eyebrow="Dan & Harry"
        title="Admin"
        lead="Tick what you rate, then publish. The site picks it up on the next deploy."
      />

      <Container className="py-8">
        {!configured ? (
          <div className="mx-auto max-w-lg space-y-3">
            <Panel tone="flag" title="Set a password first">
              <p className="text-sm leading-relaxed text-soft">
                Add <code className="font-mono text-[0.8rem]">ADMIN_PASSWORD</code> in Vercel →
                Settings → Environment Variables and redeploy. That is the whole sign-in.
              </p>
            </Panel>
            <Panel title="And one for saving">
              <p className="text-sm leading-relaxed text-soft">
                <code className="font-mono text-[0.8rem]">GITHUB_TOKEN</code> — a fine-grained token
                with Contents: Read and write on this repository. Without it you can still browse
                and tick, but publishing will fail.
              </p>
            </Panel>
          </div>
        ) : !session ? (
          <AdminLogin />
        ) : (
          <div className="space-y-10">
            <AdminEditor
              items={items}
              canSave={canSave}
              configNote={
                canSave
                  ? undefined
                  : "GITHUB_TOKEN is not set on this deployment, so changes cannot be published yet."
              }
            />

            {health.length ? (
              <div className="border-t border-hair pt-8">
                <p className="label mb-1 text-mute">Needs re-reading</p>
                <p className="mb-4 text-sm leading-relaxed text-soft">
                  Listed entries whose page no longer matches what we wrote. Re-read on a
                  weekly sweep — {healthChecked} of {tools.length + resources.length} checked so
                  far. Nothing here has been changed; each one needs rewriting by hand.
                </p>
                <div className="space-y-2">
                  {health.slice(0, 20).map((entry) => (
                    <div key={entry.slug} className="surface flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3">
                      <a
                        href={`/${entry.kind}s/${entry.slug}`}
                        className="text-sm font-medium hover:text-[var(--accent)]"
                      >
                        {entry.name}
                      </a>
                      {entry.findings.map((finding) => (
                        <span key={finding.note} className="min-w-0 font-mono text-[11px] text-mute">
                          <span
                            className="mr-1.5 rounded-full px-1.5 py-px uppercase"
                            style={
                              finding.level === "dead"
                                ? { background: "rgb(255 107 107 / 0.14)", color: "#ff8b8b" }
                                : { background: "var(--accent-wash)", color: "var(--accent-soft)" }
                            }
                          >
                            {finding.level}
                          </span>
                          {finding.note}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="border-t border-hair pt-8">
              <p className="label mb-1 text-mute">Discovery queue</p>
              <p className="mb-4 text-sm leading-relaxed text-soft">
                Found by the watchers and link-checked, but not written up. Add publishes it
                marked “Not assessed” with only the facts we verified; Never stops it being
                offered again.
              </p>
              <ProposalQueue items={queue} canSave={canSave} />
            </div>
          </div>
        )}
      </Container>
    </>
  );
}
