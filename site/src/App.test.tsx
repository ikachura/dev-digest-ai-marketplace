import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";
import { navigate } from "./lib/router.ts";
import { strings } from "./strings.ts";
import { makeSiteFiles, stubSite } from "./test/fixtures.ts";

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

function openSite(hash: string) {
  window.history.replaceState(null, "", hash);
  return render(<App />);
}

let scrollTo: ReturnType<typeof vi.fn>;
beforeEach(() => {
  scrollTo = vi.fn();
  vi.stubGlobal("scrollTo", scrollTo);
});

describe("screens", () => {
  it.each([
    ["#/", strings.home.title],
    ["#/search", strings.search.title],
    ["#/plugin/alpha-tools", "alpha-tools"],
    ["#/artifact/skill:alpha-tools:check-code", "alpha-tools:check-code"],
    ["#/artifact/agent:alpha-tools:code-reader", "alpha-tools:code-reader"],
    ["#/whats-new", strings.whatsNew.title],
    ["#/getting-started", strings.gettingStarted.title],
    ["#/nothing-here", strings.notFound.title],
    ["#/plugin/%E0%A4%A", strings.notFound.title],
    ["#/plugin/removed", strings.notFound.title],
    ["#/artifact/skill:alpha-tools:removed", strings.notFound.title],
    ["#/artifact/plugin:alpha-tools:alpha-tools", strings.notFound.title],
  ])("%s opens its screen", async (hash, title) => {
    stubSite();
    openSite(hash);
    expect(await heading(title)).toBeTruthy();
  });

  it("does not say that a plugin was not found while the catalog loads", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    openSite("#/plugin/alpha-tools");
    expect(screen.queryByText(strings.notFound.title)).toBeNull();
  });

  it("sets the title, focuses the heading and scrolls up on a new screen, but not on Back", async () => {
    stubSite();
    openSite("#/search");
    await heading(strings.search.title);
    expect(document.title).toBe(strings.documentTitle(strings.screenTitles.search));
    expect(scrollTo).not.toHaveBeenCalled();

    act(() => navigate({ screen: "plugin", name: "alpha-tools" }));
    const title = await heading("alpha-tools");
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(document.title).toBe(strings.documentTitle("alpha-tools"));
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);

    act(() => window.history.back());
    const back = await heading(strings.search.title);
    await waitFor(() => expect(document.activeElement).toBe(back));
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe("problems", () => {
  it("shows the error in place of the page, and Retry brings the page back", async () => {
    const files = makeSiteFiles();
    const stats = files["stats.json"];
    delete files["stats.json"];
    stubSite(files);
    openSite("#/plugin/alpha-tools");
    expect(await screen.findByText(strings.problem.errorTitle)).toBeTruthy();
    files["stats.json"] = stats;
    await userEvent.click(screen.getByRole("button", { name: strings.common.retry }));
    expect(await heading("alpha-tools")).toBeTruthy();
  });

  it("does not show data of another build, and Reload refreshes the cached page first", async () => {
    const files = makeSiteFiles();
    files["index.json"] = { ...(files["index.json"] as object), buildId: "older-build" };
    const fetchMock = stubSite(files);
    openSite("#/plugin/alpha-tools");
    expect(await screen.findByText(strings.problem.updatedTitle)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "alpha-tools" })).toBeNull();

    // jsdom cannot reload a page: the "Not implemented: navigation" line in the output is that call.
    await userEvent.click(screen.getByRole("button", { name: strings.common.reload }));
    const [url, init] = fetchMock.mock.lastCall!;
    expect(url).toBe(`${window.location.origin}/`);
    expect(init?.cache).toBe("reload");
  });
});
