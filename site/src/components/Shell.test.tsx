import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { strings } from "../strings.ts";
import type { CatalogIndex } from "../types.ts";
import { COMMIT_SHA, makeSiteFiles, REPO_URL, stubSite } from "../test/fixtures.ts";

function open(hash: string, files = makeSiteFiles()) {
  stubSite(files);
  vi.stubGlobal("scrollTo", vi.fn());
  window.history.replaceState(null, "", hash);
  return render(<App />);
}

describe("Shell", () => {
  it.each(["#/", "#/search", "#/plugin/alpha-tools", "#/whats-new", "#/getting-started", "#/unknown"])("gives access to everything on %s", async (hash) => {
    open(hash);
    const bottom = within(screen.getByRole("contentinfo"));
    const commit = await bottom.findByRole("link", { name: new RegExp(COMMIT_SHA.slice(0, 7)) });
    expect(commit.getAttribute("href")).toBe(`${REPO_URL}/commit/${COMMIT_SHA}`);
    expect(bottom.getByText(strings.shell.built("2026-02-01"))).toBeTruthy();
    expect(bottom.getByRole("link", { name: /GitHub repository/ }).getAttribute("href")).toBe(strings.links.repository);
    expect(bottom.getByRole("link", { name: strings.shell.licences }).getAttribute("href")).toBe("licences.txt");

    // Testing Library also counts a <header> inside main; the top bar comes first
    const top = within(screen.getAllByRole("banner")[0]!);
    expect(top.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["#/", "#/search", "#/whats-new", "#/getting-started"]);
    expect(top.getByRole("button", { name: strings.shell.quickSearch })).toBeTruthy();
    expect(top.getByRole("radiogroup", { name: strings.shell.theme })).toBeTruthy();
  });

  it("marks a local build in place of the commit", async () => {
    const files = makeSiteFiles();
    const index = files["index.json"] as CatalogIndex;
    files["index.json"] = { ...index, commit: { ...index.commit, local: true } };
    open("#/", files);
    expect(await screen.findByText(strings.shell.localBuild)).toBeTruthy();
    expect(screen.queryByText(strings.shell.commit(index.commit.short))).toBeNull();
  });

  it("names the current screen and switches the theme", async () => {
    document.documentElement.dataset.theme = "dark";
    open("#/search");
    const nav = within(screen.getByRole("navigation", { name: strings.shell.navigation }));
    expect(nav.getByRole("link", { name: strings.shell.search }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: strings.shell.whatsNew }).hasAttribute("aria-current")).toBe(false);

    await userEvent.click(screen.getByRole("radio", { name: strings.shell.themeLight }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("radio", { name: strings.shell.themeLight }).getAttribute("aria-checked")).toBe("true");
    delete document.documentElement.dataset.theme;
  });

  it("skips to the content without changing the address", async () => {
    open("#/search");
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(window.location.hash).toBe("#/search");
  });
});
