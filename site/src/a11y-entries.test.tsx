import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { CatalogProvider, useCatalog, type Catalog } from "./lib/catalog.tsx";
import { ArtifactPage } from "./pages/ArtifactPage.tsx";
import { GettingStartedPage } from "./pages/GettingStartedPage.tsx";
import { PluginPage } from "./pages/PluginPage.tsx";
import { WhatsNewPage } from "./pages/WhatsNewPage.tsx";
import { makeAgent, makePlugin, makeSiteFiles, makeSkill, stubSite } from "./test/fixtures.ts";
import type { AgentEntry, SkillEntry } from "./types.ts";
import type { ReactNode } from "react";

const skill = makeSkill({ files: ["references/a.md"], userOnly: true });
const agent = makeAgent({ disallowedTools: ["Edit"] });
const plugin = makePlugin({
  status: "deprecated",
  tagged: false,
  deprecation: { notice: "Old.", replacement: null },
  secrets: [{ name: "SERVICE_ID", purpose: "Account.", required: false }],
  dependencies: [{ name: "outside@market", range: null, inCatalog: false }],
  contents: {
    skills: [{ id: skill.id, name: skill.name, description: skill.description }],
    agents: [{ id: agent.id, name: agent.name, description: agent.description }],
    hooks: [
      { event: "PreToolUse", matcher: "Bash", command: "sh a.sh" },
      { event: "SessionStart", matcher: null, command: "echo ready" },
    ],
    commands: ["review"],
    mcpServers: ["server"],
  },
});

function Harness({ page }: { page: (catalog: Catalog) => ReactNode }) {
  const state = useCatalog();
  return <main>{state.status === "ready" ? page(state.catalog) : null}</main>;
}

async function problems(page: (catalog: Catalog) => ReactNode, ready: string) {
  stubSite(makeSiteFiles([plugin, skill, agent]));
  const { container } = render(
    <CatalogProvider>
      <Harness page={page} />
    </CatalogProvider>,
  );
  await screen.findAllByText(ready);
  // jsdom has no layout, so contrast is a live check
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return result.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(" ")}`);
}

const artifact = (entry: SkillEntry | AgentEntry) => (catalog: Catalog) => <ArtifactPage catalog={catalog} entry={entry} />;

describe("axe finds no serious problem", () => {
  it.each([
    ["plugin", (catalog: Catalog) => <PluginPage catalog={catalog} entry={catalog.pluginByName.get(plugin.name)!} />, "README.md of alpha-tools."],
    ["skill", artifact(skill), "Text of check-code."],
    ["agent", artifact(agent), "Text of code-reader."],
    ["What's new", (catalog: Catalog) => <WhatsNewPage catalog={catalog} />, "First release."],
    ["Getting started", () => <GettingStartedPage />, "/reload-plugins"],
  ] as const)("on the %s page", async (_name, page, ready) => {
    expect(await problems(page, ready)).toEqual([]);
  });
});
