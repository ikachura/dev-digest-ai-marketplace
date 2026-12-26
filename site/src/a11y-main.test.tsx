import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { strings } from "./strings.ts";
import { makeSiteFiles, stubSite, type SiteFiles } from "./test/fixtures.ts";

beforeEach(() => void vi.stubGlobal("scrollTo", vi.fn()));

/** jsdom draws nothing, so contrast is checked in a browser. */
async function seriousProblems(): Promise<string[]> {
  const { violations } = await axe.run(document, { rules: { "color-contrast": { enabled: false } } });
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.html}`);
}

function open(hash: string, files: SiteFiles | "pending" = makeSiteFiles()) {
  document.documentElement.lang = "en";
  document.title = strings.site.name;
  if (files === "pending") vi.stubGlobal("fetch", () => new Promise(() => {}));
  else stubSite(files);
  window.history.replaceState(null, "", hash);
  render(<App />);
}

describe("accessibility of the main screens", () => {
  it.each([
    ["home", "#/", strings.home.whatsNew],
    ["search", "#/search?q=check&type=skill", strings.search.resultsHeading],
    ["search without results", "#/search?q=zzzzzz", strings.search.nothingFoundTitle],
    ["not found", "#/unknown", strings.notFound.title],
  ])("%s", async (_, hash, heading) => {
    open(hash);
    await screen.findByRole("heading", { name: heading });
    await screen.findByText(/^Commit/);
    expect(await seriousProblems()).toEqual([]);
  });

  it.each(["#/", "#/search"])("%s while loading", async (hash) => {
    open(hash, "pending");
    expect(screen.getAllByRole("status", { name: strings.common.loading }).length).toBeGreaterThan(0);
    expect(await seriousProblems()).toEqual([]);
  });

  it("empty catalog", async () => {
    open("#/", makeSiteFiles([], []));
    await screen.findByRole("heading", { name: strings.empty.title });
    expect(await seriousProblems()).toEqual([]);
  });

  it("load error", async () => {
    open("#/", {});
    await screen.findByRole("heading", { level: 1, name: strings.problem.errorTitle });
    expect(await seriousProblems()).toEqual([]);
  });

  it("quick search", async () => {
    open("#/");
    await screen.findByText(/^Commit/);
    await userEvent.keyboard("{Control>}k{/Control}");
    await screen.findAllByRole("option");
    expect(await seriousProblems()).toEqual([]);
  });
});
