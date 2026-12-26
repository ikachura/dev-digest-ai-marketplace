import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { strings } from "../strings.ts";
import { makeAgent, makePlugin, makeRelease, makeSiteFiles, makeSkill, stubSite, type SiteFiles } from "../test/fixtures.ts";

function openHome(files: SiteFiles) {
  stubSite(files);
  vi.stubGlobal("scrollTo", vi.fn());
  window.history.replaceState(null, "", "#/");
  render(<App />);
}

const region = async (name: string) => within(await screen.findByRole("region", { name }));

describe("HomePage", () => {
  it("shows statistics that open search filtered by type", async () => {
    openHome(makeSiteFiles([makePlugin(), makeSkill(), makeSkill({ name: "second" }), makeAgent()]));
    await screen.findByRole("region", { name: strings.home.whatsNew });
    const links = (await region(strings.home.statistics)).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["1 Plugin", "2 Skills", "1 Agent"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#/search?type=plugin", "#/search?type=skill", "#/search?type=agent"]);
    await userEvent.click(links[1]!);
    expect(await screen.findByText(strings.search.results(2))).toBeTruthy();
  });

  it("shows the first six plugins by name and the three newest releases", async () => {
    const names = ["golf", "bravo", "alpha", "echo", "delta", "foxtrot", "charlie"];
    const releases = ["4.0.0", "3.0.0", "2.0.0", "1.0.0"].map((version) =>
      makeRelease({ plugin: "alpha", version, tagged: version !== "4.0.0", markdown: `- **Notes** of ${version}` }),
    );
    openHome(makeSiteFiles(names.map((name) => makePlugin({ name })), releases));
    const plugins = await region(strings.home.plugins);
    await plugins.findByRole("link", { name: "alpha" });
    expect(plugins.getAllByRole("heading", { level: 3 }).map((title) => title.textContent)).toEqual(["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"]);
    expect(plugins.getByRole("link", { name: strings.home.allPlugins }).getAttribute("href")).toBe("#/search?type=plugin");

    const news = await region(strings.home.whatsNew);
    const items = news.getAllByRole("listitem");
    expect(items.map((item) => /Notes of [\d.]+/.exec(item.textContent!)?.[0])).toEqual(["Notes of 4.0.0", "Notes of 3.0.0", "Notes of 2.0.0"]);
    expect(items.map((item) => item.textContent!.includes(strings.common.notTaggedYet))).toEqual([true, false, false]);
    expect(news.getByRole("link", { name: strings.home.allReleases }).getAttribute("href")).toBe("#/whats-new");
  });

  it("opens search with the query of the field", async () => {
    openHome(makeSiteFiles());
    await userEvent.type(screen.getByRole("textbox", { name: strings.home.searchLabel }), " check code {Enter}");
    expect(window.location.hash).toBe("#/search?q=check+code");
  });

  it("says that the catalog is empty and links to CONTRIBUTING.md", async () => {
    openHome(makeSiteFiles([], []));
    expect(await screen.findByRole("heading", { name: strings.empty.title })).toBeTruthy();
    expect(screen.getByRole("link", { name: new RegExp(strings.empty.action) }).getAttribute("href")).toBe(strings.links.contributing);
    expect(screen.queryByRole("heading", { name: strings.home.whatsNew })).toBeNull();
  });

  it("shows no number and no empty text while loading", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    window.history.replaceState(null, "", "#/");
    render(<App />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(strings.home.title);
    expect(screen.getByRole("status", { name: strings.common.loading })).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(/\d/);
    expect(screen.queryByText(strings.empty.title)).toBeNull();
  });
});
