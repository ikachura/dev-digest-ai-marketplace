import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CatalogProvider, useCatalog } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";
import { COMMIT_SHA, REPO_URL, makeAgent, makePlugin, makeSiteFiles, makeSkill, stubSite } from "../test/fixtures.ts";
import type { Entry, PluginEntry } from "../types.ts";
import { PluginPage } from "./PluginPage.tsx";

function Harness({ name }: { name: string }) {
  const state = useCatalog();
  if (state.status !== "ready") return <PluginPage catalog={null} entry={null} />;
  return <PluginPage catalog={state.catalog} entry={state.catalog.pluginByName.get(name)!} />;
}

async function open(plugin: PluginEntry, others: Entry[] = [], change: (files: Record<string, unknown>) => void = () => {}) {
  const files = makeSiteFiles([plugin, ...others]);
  change(files);
  stubSite(files);
  const view = render(
    <CatalogProvider>
      <Harness name={plugin.name} />
    </CatalogProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: plugin.name });
  return view;
}

const page = () => document.body.textContent!;

/** The value of one fact. */
function fact(label: string): string {
  const term = screen.getAllByRole("term").find((element) => element.textContent === label)!;
  return term.nextElementSibling!.textContent!;
}

const complete = () =>
  makePlugin({
    name: "alpha-tools",
    version: "1.2.0",
    status: "experimental",
    keywords: ["review", "react"],
    owner: "@team",
    lastEval: { date: "2026-01-31", pluginVersion: "1.2.0" },
    networkAccess: { used: true, details: "Sends the diff to a reviewer." },
    secrets: [{ name: "SERVICE_ID", purpose: "Chooses the account.", required: true }],
    dependencies: [
      { name: "beta-kit", range: "^1.0.0", inCatalog: true },
      { name: "outside@market", range: null, inCatalog: false },
    ],
    contents: {
      skills: [{ id: "skill:alpha-tools:check-code", name: "check-code", description: "Checks code." }],
      agents: [{ id: "agent:alpha-tools:code-reader", name: "code-reader", description: "Reads code." }],
      hooks: [{ event: "PreToolUse", matcher: "Bash", command: "sh guard.sh" }],
      commands: ["report:short"],
      mcpServers: ["review-server"],
    },
  });

describe("a complete plugin", () => {
  it("shows every item of S5-18", async () => {
    await open(complete(), [makeSkill(), makeAgent(), makePlugin({ name: "beta-kit" })]);
    await screen.findByText("README.md of alpha-tools.");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("alpha-tools");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(page()).toContain("Helps with alpha-tools.");
    expect(page()).toContain("1.2.0");
    expect(page()).toContain("Experimental");
    expect(fact(strings.plugin.owner)).toBe("@team");
    expect(fact(strings.plugin.support)).toContain("GitHub issues");
    expect(fact(strings.plugin.lastEval)).toBe("2026-01-31, on version 1.2.0");
    expect(fact(strings.plugin.keywords)).toBe("reviewreact");
    expect(screen.getByRole("link", { name: "react" }).getAttribute("href")).toBe("#/search?keyword=react");
    expect(fact(strings.plugin.networkAccess)).toBe("Uses the networkSends the diff to a reviewer.");
    expect(fact(strings.plugin.secrets)).toBe("SERVICE_IDRequiredChooses the account.");

    expect(screen.getByRole("link", { name: "beta-kit" }).getAttribute("href")).toBe("#/plugin/beta-kit");
    expect(page()).toContain("^1.0.0");
    expect(screen.queryByRole("link", { name: "outside@market" })).toBeNull();
    expect(page()).toContain("Not in this catalog");

    expect(screen.getByRole("link", { name: "check-code" }).getAttribute("href")).toBe("#/artifact/skill:alpha-tools:check-code");
    expect(screen.getByRole("link", { name: "code-reader" }).getAttribute("href")).toBe("#/artifact/agent:alpha-tools:code-reader");
    for (const text of ["Checks code.", "Reads code.", "PreToolUse", "Bash", "sh guard.sh", "report:short", "review-server"]) {
      expect(page()).toContain(text);
    }

    expect(page()).toContain("/plugin install alpha-tools@dev-digest-ai-marketplace");
    expect(page()).toContain("Installs alpha-tools");
    expect(screen.getByRole("button", { name: strings.install.copy })).toBeTruthy();
    for (const title of ["README", "Compatibility", "Changelog"]) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeTruthy();
    }
    expect(page()).toContain("COMPATIBILITY.md of alpha-tools.");
    expect(page()).toContain("CHANGELOG.md of alpha-tools.");
    const directory = screen.getByRole("link", { name: /View the directory/ });
    expect(directory.getAttribute("href")).toBe(`${REPO_URL}/tree/${COMMIT_SHA}/plugins/alpha-tools`);
    expect(directory.getAttribute("target")).toBe("_blank");
    expect(page()).not.toContain(strings.common.notTaggedYet);
  });

  it("keeps the one-column order in the HTML: facts, dependencies, contents, texts", async () => {
    await open(complete());
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Install", "Facts", "Dependencies", "Contents", "README", "Compatibility", "Changelog"]);
  });

  it("marks a version without a release tag", async () => {
    await open(makePlugin({ tagged: false }));
    // In the header and next to the version of the last eval
    expect(screen.getAllByText(strings.common.notTaggedYet)).toHaveLength(2);
  });

  it("copies exactly the install command", async () => {
    const user = userEvent.setup();
    await open(makePlugin());
    await user.click(screen.getByRole("button", { name: strings.install.copy }));
    expect(await navigator.clipboard.readText()).toBe("/plugin install alpha-tools@dev-digest-ai-marketplace");
  });
});

describe("a minimal plugin", () => {
  const minimal = () => makePlugin({ keywords: [], owner: null, supportChannel: null, lastEval: null });
  const noDocuments = (files: Record<string, unknown>) => {
    const body = files["bodies/plugin/alpha-tools.json"] as Record<string, unknown>;
    files["bodies/plugin/alpha-tools.json"] = { ...body, readme: null, changelog: null, compatibility: null };
  };

  it("says Not provided for every optional value and file", async () => {
    await open(minimal(), [], noDocuments);
    for (const label of [strings.plugin.owner, strings.plugin.support, strings.plugin.lastEval, strings.plugin.keywords]) {
      expect(fact(label)).toBe(strings.common.notProvided);
    }
    for (const title of ["README", "Compatibility", "Changelog"]) {
      const section = screen.getByRole("heading", { level: 2, name: title }).closest("section")!;
      expect(await within(section).findByText(strings.common.notProvided)).toBeTruthy();
    }
  });

  it("says that it has no dependencies, secrets or components", async () => {
    await open(minimal(), [], noDocuments);
    expect(page()).toContain(strings.plugin.noDependencies);
    expect(fact(strings.plugin.secrets)).toBe(strings.plugin.noSecrets);
    expect(page()).toContain(strings.plugin.noContents);
    expect(page()).toContain(strings.plugin.networkNotUsed);
  });
});

describe("eval and deprecation", () => {
  it("marks a version without a release tag in the eval facts too", async () => {
    await open(makePlugin({ version: "1.1.0", tagged: false, lastEval: { date: "2026-01-31", pluginVersion: "1.1.0" } }));
    expect(fact(strings.plugin.lastEval)).toBe("2026-01-31, on version 1.1.0 Not tagged yet");
  });

  it("marks the current version in the sentence about a missing eval", async () => {
    await open(makePlugin({ version: "1.1.0", tagged: false, lastEval: { date: "2026-01-31", pluginVersion: "1.0.0" } }));
    expect(fact(strings.plugin.lastEval)).toMatch(/1\.0\.0The current version 1\.1\.0 has no recorded eval\. Not tagged yet$/);
  });

  it("says that the current version has no recorded eval", async () => {
    await open(makePlugin({ version: "1.1.0", lastEval: { date: "2026-01-31", pluginVersion: "1.0.0" } }));
    expect(fact(strings.plugin.lastEval)).toBe(
      "2026-01-31, on version 1.0.0The current version 1.1.0 has no recorded eval.",
    );
    for (const version of ["1.0.0", "1.1.0"]) {
      const inFacts = screen.getAllByText(version).filter((element) => element.closest("dd"));
      expect(inFacts.map((element) => element.className)).toEqual(["mono"]);
    }
  });

  const deprecated = (replacement: string | null) =>
    makePlugin({ status: "deprecated", deprecation: { notice: "No more updates.", replacement } });

  it("shows the notice and a linked replacement above the install command", async () => {
    await open(deprecated("beta-kit"), [makePlugin({ name: "beta-kit" })]);
    const notice = screen.getByText("No more updates.");
    const command = screen.getByText("/plugin install alpha-tools@dev-digest-ai-marketplace");
    expect(notice.compareDocumentPosition(command) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: "beta-kit" }).getAttribute("href")).toBe("#/plugin/beta-kit");
  });

  it("names a replacement that is not in the catalog without a link", async () => {
    await open(deprecated("gone-kit"));
    expect(screen.getByText("gone-kit")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "gone-kit" })).toBeNull();
  });

  it("says when no replacement is named", async () => {
    await open(deprecated(null));
    expect(screen.getByText(strings.entry.noReplacement)).toBeTruthy();
  });
});

describe("a text that cannot be loaded", () => {
  it("keeps the facts and the install command and offers Retry", async () => {
    const user = userEvent.setup();
    const plugin = makePlugin();
    const files = makeSiteFiles([plugin]);
    const body = files[plugin.body];
    delete files[plugin.body];
    stubSite(files);
    render(
      <CatalogProvider>
        <Harness name={plugin.name} />
      </CatalogProvider>,
    );

    expect(await screen.findByRole("heading", { level: 2, name: strings.entry.textErrorTitle })).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(fact(strings.plugin.owner)).toBe("@example");
    expect(page()).toContain(plugin.installCommand);
    expect(screen.queryByRole("heading", { name: "README" })).toBeNull();

    files[plugin.body] = body;
    await user.click(screen.getByRole("button", { name: strings.common.retry }));
    expect(await screen.findByText("README.md of alpha-tools.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("repeated titles", () => {
  it("leaves out a first heading that only repeats the section title", async () => {
    await open(makePlugin(), [], (files) => {
      const body = files["bodies/plugin/alpha-tools.json"] as Record<string, unknown>;
      const changelog = { path: "plugins/alpha-tools/CHANGELOG.md", markdown: "# Changelog\n\n## [Unreleased]\n\n- Soon.\n" };
      files["bodies/plugin/alpha-tools.json"] = { ...body, changelog };
    });
    await screen.findByText("Soon.");
    expect(screen.getAllByRole("heading", { name: "Changelog" })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "[Unreleased]" })).toBeTruthy();
  });
});
