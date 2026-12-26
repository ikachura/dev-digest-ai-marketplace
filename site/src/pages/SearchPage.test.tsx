import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { strings } from "../strings.ts";
import { makeAgent, makePlugin, makeSiteFiles, makeSkill, stubSite } from "../test/fixtures.ts";
import type { Entry } from "../types.ts";

const FILTERS = strings.search.filters;
const beta = makePlugin({ name: "beta-tools", status: "experimental", keywords: ["planning"] });
const ENTRIES = [makePlugin(), beta, makeSkill(), makeSkill({ plugin: "beta-tools", name: "make-plan" }), makeAgent()];

async function openSearch(query = "", entries: Entry[] = ENTRIES) {
  stubSite(makeSiteFiles(entries));
  window.history.replaceState(null, "", `#/search${query}`);
  render(<App />);
  await screen.findByRole("heading", { name: strings.search.resultsHeading });
}

const field = () => screen.getByRole("textbox", { name: strings.search.label }) as HTMLInputElement;
const cards = () => within(screen.getByRole("region", { name: strings.search.resultsHeading })).queryAllByRole("heading", { level: 3 }).map((title) => title.textContent);
const counted = (value: number) => expect(screen.getByRole("status").textContent).toBe(strings.search.results(value));

describe("SearchPage", () => {
  it("shows all entries without a query and follows the query in the address", async () => {
    await openSearch();
    expect(cards()).toEqual(["alpha-tools", "beta-tools", "check-code", "make-plan", "code-reader"]);
    counted(5);
    const steps = window.history.length;
    await userEvent.type(field(), "make plan");
    expect(cards()[0]).toBe("make-plan");
    expect(window.location.hash).toBe("#/search?q=make+plan");
    expect(window.history.length).toBe(steps);
  });

  it("filters from the menu, shows the selected values and keeps them in the address", async () => {
    await openSearch("?type=skill");
    expect(cards()).toEqual(["check-code", "make-plan"]);
    await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${FILTERS.status}`) }));
    await userEvent.click(screen.getByRole("checkbox", { name: strings.statuses.experimental }));
    expect(cards()).toEqual(["make-plan"]);
    expect(window.location.hash).toBe("#/search?type=skill&status=experimental");
    await userEvent.click(screen.getByRole("button", { name: FILTERS.remove(`${FILTERS.type}: ${strings.types.skill}`) }));
    expect(cards()).toEqual(["beta-tools", "make-plan"]);
    await userEvent.click(screen.getByRole("button", { name: FILTERS.clear }));
    expect(window.location.hash).toBe("#/search");
  });

  it("ignores filter values that do not exist", async () => {
    await openSearch("?type=robot&status=old&plugin=removed&keyword=gone&plugin=beta-tools");
    expect(cards()).toEqual(["beta-tools", "make-plan"]);
    expect(screen.queryByText(/removed|gone/)).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Remove filter/ })).toHaveLength(1);
  });

  it("repeats the query when nothing matches, and the button clears query and filters", async () => {
    await openSearch("?q=zzzzzz&type=skill");
    expect(screen.getByText(strings.search.nothingFound("zzzzzz"))).toBeTruthy();
    counted(0);
    await userEvent.click(screen.getByRole("button", { name: strings.search.clearAll }));
    expect(window.location.hash).toBe("#/search");
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
    expect(cards()).toHaveLength(5);
  });

  it("shows 50, 100, then 101 cards, and a new query starts at 50 again", async () => {
    const skills = Array.from({ length: 100 }, (_, i) => makeSkill({ name: `skill-${i}` }));
    await openSearch("", [makePlugin(), ...skills]);
    const more = () => screen.queryByRole("button", { name: strings.common.showMore });
    expect(cards()).toHaveLength(50);
    counted(101);
    await userEvent.click(more()!);
    expect(cards()).toHaveLength(100);
    await waitFor(() => expect(document.activeElement?.textContent).toBe(cards()[50]));
    await userEvent.click(more()!);
    expect(cards()).toHaveLength(101);
    expect(more()).toBeNull();
    expect(document.activeElement?.textContent).toBe(cards()[100]);
    await userEvent.type(field(), "skill");
    expect(cards()).toHaveLength(50);
  }, 20_000);

  it("says that the catalog is empty", async () => {
    stubSite(makeSiteFiles([], []));
    window.history.replaceState(null, "", "#/search");
    render(<App />);
    expect(await screen.findByRole("heading", { name: strings.empty.title })).toBeTruthy();
    expect(screen.getByRole("link", { name: new RegExp(strings.empty.action) }).getAttribute("href")).toBe(strings.links.contributing);
    expect(screen.queryByText(strings.search.nothingFoundTitle)).toBeNull();
  });

  it("keeps a query typed while loading and shows no count or empty text", async () => {
    let answer = () => {};
    const files = makeSiteFiles(ENTRIES);
    vi.stubGlobal("fetch", (url: string) => new Promise((resolve) => {
      const before = answer;
      answer = () => { before(); resolve(Response.json(files[url.split("?")[0]!])); };
    }));
    window.history.replaceState(null, "", "#/search");
    render(<App />);
    await userEvent.type(field(), "plan");
    expect(screen.queryByText(/\d result|Nothing found/)).toBeNull();
    const before = field();
    answer();
    await screen.findByRole("link", { name: "make-plan" });
    expect(field()).toBe(before);
    expect(field().value).toBe("plan");
  });
});
