import type { Metadata } from "next";
import { CopyField } from "@/components/copy-field";
import { Container, DefinitionRow, PageHeader, Panel, Section } from "@/components/page-shell";
import { Badge, Eyebrow, SectionHeading } from "@/components/ui";
import { counts, designApps } from "@/lib/data";
import { siteUrl } from "@/lib/share";

export const metadata: Metadata = {
  title: "Connect the toolbox to your assistant",
  description:
    "Add the toolbox to Claude, Cursor, ChatGPT or any MCP client and search it without opening the site.",
};

const ENDPOINT = `${siteUrl}/api/mcp`;

const ASK = `Install the Gitwork Toolbox MCP server at ${ENDPOINT}`;

const CLIENTS: { name: string; how: string; snippet?: string; language?: string }[] = [
  {
    name: "Claude Code",
    how: "One command in your terminal, from any project.",
    snippet: `claude mcp add --transport http gitwork-toolbox ${ENDPOINT}`,
  },
  {
    name: "Claude desktop & web",
    how: "Settings → Connectors → Add custom connector, then paste the URL above. No account or key.",
  },
  {
    name: "Cursor",
    how: "Settings → MCP → Add new global MCP server, then add this to the JSON.",
    snippet: `{
  "mcpServers": {
    "gitwork-toolbox": { "url": "${ENDPOINT}" }
  }
}`,
  },
  {
    name: "VS Code",
    how: "Add to .vscode/mcp.json in the project, or run “MCP: Add Server” from the command palette.",
    snippet: `{
  "servers": {
    "gitwork-toolbox": { "type": "http", "url": "${ENDPOINT}" }
  }
}`,
  },
  {
    name: "Anything else that speaks MCP",
    how: "Point it at the URL over streamable HTTP. For a client that only speaks stdio, bridge it with mcp-remote.",
    snippet: `npx -y mcp-remote ${ENDPOINT}`,
  },
];

const TOOLS: { name: string; what: string }[] = [
  {
    name: "search_toolbox",
    what: "Searches names, descriptions, categories, tags, keywords and our own notes — so “MIT licence”, “single maintainer” and “copy-paste” all work as queries. Ranked by relevance, same as the site.",
  },
  {
    name: "get_tool",
    what: "One tool in full: the real pricing, the licence, who maintains it, and what would bite on client work.",
  },
  {
    name: "get_starter",
    what: "A prompt, skill or kit with its complete text — the one call that hands back something to run rather than read.",
  },
  { name: "get_resource", what: "An article, repo or directory we read, with the takeaway and the action against it." },
  { name: "browse_catalogue", what: "The areas and categories with counts, for narrowing a search or seeing what is covered." },
  { name: "recently_added", what: "What has landed lately, newest first." },
];

export default function McpPage() {
  return (
    <>
      <PageHeader
        eyebrow="Model Context Protocol"
        title="Use the toolbox from your assistant"
        lead="Connect once and your assistant can search the shelf itself — ask it what to use for a job and it reads the write-ups, the pricing and the licence notes before answering, instead of guessing from training data."
        meta={
          <>
            <Badge tone="accent">{counts.tools} tools</Badge>
            <Badge tone="accent">{counts.starters} starters</Badge>
            <Badge>{counts.resources} resources</Badge>
            <Badge>{designApps.length} DESIGN.md specs</Badge>
          </>
        }
      />

      <Container className="py-10">
        <Section>
          <CopyField label="The server URL" value={ENDPOINT} />
          <p className="mt-3 text-sm leading-relaxed text-soft">
            Read-only, and open — no account, no API key, nothing to approve. It serves exactly
            what these pages serve.
          </p>
        </Section>

        <Section>
          <SectionHeading eyebrow="The easiest way" title="Ask your assistant to add it" />
          <p className="mb-4 mt-1 max-w-2xl text-sm leading-relaxed text-soft">
            Paste this into Claude Code, Claude, Cursor or Codex and it will do the setup itself.
          </p>
          <CopyField value={ASK} />
        </Section>

        <Section>
          <SectionHeading eyebrow="By hand" title="Per-client setup" />
          <div className="mt-4 grid gap-4 [grid-template-columns:minmax(0,1fr)]">
            {CLIENTS.map((client) => (
              <Panel key={client.name} title={client.name}>
                <p className="text-sm leading-relaxed text-soft">{client.how}</p>
                {client.snippet ? (
                  <div className="mt-3">
                    <CopyField value={client.snippet} />
                  </div>
                ) : null}
              </Panel>
            ))}
          </div>
        </Section>

        <Section>
          <SectionHeading eyebrow="What it can do" title="The tools it exposes" />
          <div className="mt-4">
            {TOOLS.map((tool) => (
              <DefinitionRow key={tool.name} term={tool.name}>
                {tool.what}
              </DefinitionRow>
            ))}
          </div>
        </Section>

        <Section className="border-t border-hair">
          <Eyebrow className="text-mute">Worth knowing</Eyebrow>
          <ul className="mt-3 grid max-w-2xl gap-2 text-sm leading-relaxed text-soft">
            <li>
              It is read-only. There is no tool that writes, and nothing it returns comes from the
              admin side of the site.
            </li>
            <li>
              Entries carry our verdict, not just a description. Low-rated tools are still returned —
              the rating is in the response, so your assistant can weigh it.
            </li>
            <li>
              The catalogue changes when we add to it. Your assistant reads it live, so there is
              nothing to re-sync.
            </li>
          </ul>
        </Section>
      </Container>
    </>
  );
}
