import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MiniSearch from "minisearch";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { strings } from "../strings.ts";
import { makePlugin, makeSiteFiles, makeSkill, stubSite, type SiteFiles } from "../test/fixtures.ts";

const TEN_SKILLS = Array.from({ length: 10 }, (_, i) => makeSkill({ name: `skill-${i}` }));

beforeEach(() => void vi.stubGlobal("scrollTo", vi.fn()));

async function openSite(hash = "#/getting-started", files: SiteFiles = makeSiteFiles([makePlugin(), ...TEN_SKILLS])) {
  stubSite(files);
  window.history.replaceState(null, "", hash);
  render(<App />);
  await screen.findByText(/^Commit/);
}

const input = () => screen.getByRole("combobox", { name: strings.quickSearch.label });
const options = () => screen.getAllByRole("option");
const activeOption = () => document.getElementById(input().getAttribute("aria-activedescendant")!);

describe("QuickSearch", () => {
  it("works with the keyboard only: open, arrows, Enter", async () => {
    await openSite();
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(document.activeElement).toBe(input());
    expect(options()).toHaveLength(8);
    expect(activeOption()).toBe(options()[0]);

    await userEvent.type(input(), "skill-3");
    expect(activeOption()?.textContent).toContain("skill-3");
    await userEvent.clear(input());
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(activeOption()).toBe(options()[2]);
    expect(options().map((option) => option.getAttribute("aria-selected")).filter((value) => value === "true")).toHaveLength(1);
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(activeOption()).toBe(options()[7]);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    const title = await screen.findByRole("heading", { level: 1, name: "alpha-tools:skill-0" });
    expect(window.location.hash).toBe("#/artifact/skill:alpha-tools:skill-0");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it("closes with one Escape, also with a query, and returns the focus", async () => {
    await openSite();
    const link = screen.getByRole("link", { name: strings.shell.whatsNew });
    link.focus();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await userEvent.type(input(), "skill");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(link);
    // The next time it starts empty
    await userEvent.click(screen.getByRole("button", { name: strings.shell.quickSearch }));
    expect((input() as HTMLInputElement).value).toBe("");
  });

  it("opens with the same key of a keyboard that is not Latin, but not with other combinations", async () => {
    await openSite();
    fireEvent.keyDown(window, { key: "k", code: "KeyK" });
    fireEvent.keyDown(window, { key: "K", code: "KeyK", ctrlKey: true, shiftKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    const notPrevented = fireEvent.keyDown(window, { key: "\u043b", code: "KeyK", ctrlKey: true });
    expect(notPrevented).toBe(false);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("prepares the search index before the first opening", async () => {
    const prepared = vi.spyOn(MiniSearch.prototype, "addAll");
    await openSite();
    await waitFor(() => expect(prepared).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(options()).toHaveLength(8);
    expect(prepared).toHaveBeenCalledTimes(1);
  });

  it("links to all results with the query", async () => {
    await openSite();
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(input(), "skill 3");
    const link = within(screen.getByRole("dialog")).getByRole("link", { name: strings.quickSearch.allResults });
    expect(link.getAttribute("href")).toBe("#/search?q=skill+3");
    await userEvent.click(link);
    expect(await screen.findByRole("heading", { level: 1, name: strings.search.title })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("returns the focus when the chosen entry is already on the screen", async () => {
    await openSite("#/plugin/alpha-tools");
    const button = screen.getByRole("button", { name: strings.shell.quickSearch });
    await userEvent.click(button);
    await userEvent.type(input(), "alpha-tools{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("says that nothing was found, and Enter then does nothing", async () => {
    await openSite();
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(input(), "zzzzzz{Enter}");
    expect(screen.getByText(strings.search.nothingFound("zzzzzz"))).toBeTruthy();
    expect(input().getAttribute("aria-expanded")).toBe("false");
    expect(window.location.hash).toBe("#/getting-started");

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("heading", { name: strings.search.nothingFoundTitle })).toBeTruthy();
    expect(dialog.queryByRole("link", { name: strings.quickSearch.allResults })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: strings.search.clearQuery }));
    expect(document.activeElement).toBe(input());
    expect(options()).toHaveLength(8);
  });

  it("says that the catalog is empty, with the same action as the screens", async () => {
    await openSite("#/getting-started", makeSiteFiles([], []));
    await userEvent.keyboard("{Control>}k{/Control}");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("heading", { name: strings.empty.title })).toBeTruthy();
    expect(dialog.getByRole("link", { name: new RegExp(strings.empty.action) }).getAttribute("href")).toBe(strings.links.contributing);
  });

  it("shows no count while loading, and the error with Retry", async () => {
    let answer = () => {};
    vi.stubGlobal("fetch", () => new Promise((resolve) => {
      const before = answer;
      answer = () => { before(); resolve(new Response("", { status: 500 })); };
    }));
    window.history.replaceState(null, "", "#/getting-started");
    render(<App />);
    await userEvent.keyboard("{Control>}k{/Control}");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("status", { name: strings.common.loading })).toBeTruthy();
    expect(dialog.queryByText(/result/i)).toBeNull();
    answer();
    expect(await dialog.findByRole("button", { name: strings.common.retry })).toBeTruthy();
  });
});
