import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CatalogProvider, useCatalog } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";
import { COMMIT_SHA, REPO_URL, makeAgent, makePlugin, makeSiteFiles, makeSkill, stubSite } from "../test/fixtures.ts";
import type { AgentEntry, PluginEntry, SkillEntry } from "../types.ts";
import { ArtifactPage } from "./ArtifactPage.tsx";

function Harness({ id }: { id: string }) {
  const state = useCatalog();
  if (state.status !== "ready") return <ArtifactPage catalog={null} entry={null} />;
  return <ArtifactPage catalog={state.catalog} entry={state.catalog.byId.get(id) as SkillEntry | AgentEntry} />;
}

async function open(entry: SkillEntry | AgentEntry, plugin: PluginEntry = makePlugin(), failText = false) {
  const files = makeSiteFiles([plugin, entry]);
  if (failText) delete files[entry.body];
  stubSite(files);
  render(
    <CatalogProvider>
      <Harness id={entry.id} />
    </CatalogProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: `alpha-tools:${entry.name}` });
}

const page = () => document.body.textContent!;

function fact(label: string): string {
  const term = screen.getAllByRole("term").find((element) => element.textContent === label)!;
  return term.nextElementSibling!.textContent!;
}

describe("a skill", () => {
  it("shows its plugin, files, how it starts and its text", async () => {
    await open(makeSkill({ files: ["references/checklist.md"], userOnly: true }), makePlugin({ tagged: false }));
    expect(await screen.findByText("Text of check-code.")).toBeTruthy();

    const trail = screen.getByRole("navigation", { name: strings.entry.breadcrumb });
    expect(trail.querySelector("a")!.getAttribute("href")).toBe("#/plugin/alpha-tools");
    expect(page()).toContain("Skill check-code.");
    expect(fact(strings.artifact.plugin)).toBe("alpha-tools");
    expect(fact(strings.artifact.pluginVersion)).toBe(`1.0.0${strings.common.notTaggedYet}`);
    expect(fact(strings.artifact.pluginStatus)).toBe("Approved");
    expect(fact(strings.artifact.start)).toBe(strings.artifact.userOnly);
    expect(screen.getByRole("link", { name: /checklist/ }).getAttribute("href")).toBe(
      `${REPO_URL}/blob/${COMMIT_SHA}/plugins/alpha-tools/skills/check-code/references/checklist.md`,
    );
    expect(screen.getByRole("link", { name: /View the file/ }).getAttribute("href")).toBe(
      `${REPO_URL}/blob/${COMMIT_SHA}/plugins/alpha-tools/skills/check-code/SKILL.md`,
    );
    expect(page()).toContain("/plugin install alpha-tools@dev-digest-ai-marketplace");
    expect(page()).toContain("Installs alpha-tools");
    expect(page()).toContain("installed together with its plugin alpha-tools");
  });

  it("says when it has no other files and is not limited to the user", async () => {
    await open(makeSkill());
    expect(fact(strings.artifact.files)).toBe(strings.artifact.noFiles);
    expect(page()).not.toContain(strings.artifact.userOnly);
  });

  it("shows the deprecation of its plugin above the install command", async () => {
    await open(makeSkill(), makePlugin({ status: "deprecated", deprecation: { notice: "Old.", replacement: null } }));
    const notice = screen.getByText("Old.");
    const command = screen.getByText("/plugin install alpha-tools@dev-digest-ai-marketplace");
    expect(notice.compareDocumentPosition(command) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the facts and the install command when its text fails", async () => {
    await open(makeSkill(), makePlugin(), true);
    expect(await screen.findByRole("button", { name: strings.common.retry })).toBeTruthy();
    expect(fact(strings.artifact.plugin)).toBe("alpha-tools");
    expect(page()).toContain("/plugin install alpha-tools@dev-digest-ai-marketplace");
  });
});

describe("an agent", () => {
  it("shows the model, allowed and disallowed tools", async () => {
    await open(makeAgent({ disallowedTools: ["Edit", "Write"] }));
    expect(fact(strings.artifact.model)).toBe("sonnet");
    expect(fact(strings.artifact.tools)).toBe("ReadGrep");
    expect(fact(strings.artifact.disallowedTools)).toBe("EditWrite");
  });

  it("says that it is not limited to a list of tools", async () => {
    await open(makeAgent({ model: null, tools: null }));
    expect(fact(strings.artifact.model)).toBe(strings.common.notProvided);
    expect(fact(strings.artifact.tools)).toBe(strings.artifact.toolsNotLimited);
    expect(fact(strings.artifact.disallowedTools)).toBe(strings.artifact.noDisallowedTools);
  });

  it("tells an empty list of allowed tools apart", async () => {
    await open(makeAgent({ tools: [] }));
    expect(fact(strings.artifact.tools)).toBe(strings.artifact.noTools);
  });
});
