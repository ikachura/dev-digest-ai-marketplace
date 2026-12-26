import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  href,
  navigate,
  readSearch,
  replaceSearch,
  useRoute,
  useSearch,
  visitStep,
  type Route,
  type SearchState,
} from "./router.ts";

const EMPTY: SearchState = { q: "", types: [], statuses: [], plugins: [], keywords: [] };
const FULL: SearchState = {
  q: "review & 100% a+b #1 ",
  types: ["skill", "agent"],
  statuses: ["approved"],
  plugins: ["alpha-tools", "beta"],
  keywords: ["c++", "two words"],
};

function open(hash: string): void {
  window.history.replaceState(null, "", hash);
}

function routeAt(hash: string): Route {
  open(hash);
  return renderHook(() => useRoute()).result.current;
}

describe("addresses", () => {
  const screens: [string, Route][] = [
    ["#/", { screen: "home" }],
    ["#/search", { screen: "search" }],
    ["#/plugin/alpha-tools", { screen: "plugin", name: "alpha-tools" }],
    ["#/artifact/skill:alpha-tools:check-code", { screen: "artifact", id: "skill:alpha-tools:check-code" }],
    ["#/whats-new", { screen: "whats-new" }],
    ["#/getting-started", { screen: "getting-started" }],
  ];

  it.each(screens)("%s is read and written the same way", (hash, route) => {
    expect(routeAt(hash)).toEqual(route);
    expect(href(route)).toBe(hash);
  });

  it("an empty address is home, and a query does not change the screen", () => {
    expect(routeAt("/")).toEqual({ screen: "home" });
    expect(routeAt("#/search?q=a/b")).toEqual({ screen: "search" });
  });

  it.each([
    "#/unknown",
    "#/search/more",
    "#/plugin",
    "#/plugin/",
    "#/plugin/a/b",
    "#/artifact/",
    "#section",
    "#/plugin/%E0%A4%A",
    "#/%",
  ])("%s is not found", (hash) => {
    expect(routeAt(hash)).toEqual({ screen: "not-found" });
  });

  it("navigate adds a history step and shows the new screen", async () => {
    open("#/");
    const { result } = renderHook(() => useRoute());
    const steps = window.history.length;
    act(() => navigate({ screen: "plugin", name: "beta" }));
    await waitFor(() => expect(result.current).toEqual({ screen: "plugin", name: "beta" }));
    expect(window.history.length).toBe(steps + 1);
  });
});

describe("search state", () => {
  it("comes back unchanged from the address, without new history steps", () => {
    open("#/search");
    const { result } = renderHook(() => useSearch());
    const steps = window.history.length;
    act(() => replaceSearch(FULL));
    expect(result.current).toEqual(FULL);
    expect(readSearch()).toEqual(FULL);
    expect(window.location.hash).toBe(href({ screen: "search", search: FULL }));
    act(() => replaceSearch(EMPTY));
    expect(window.location.hash).toBe("#/search");
    expect(window.history.length).toBe(steps);
  });

  it("ignores unknown types and statuses, repeated values and broken %-sequences", () => {
    open("#/search?type=robot&type=skill&type=skill&status=great&plugin=&keyword=a&keyword=a&q=100%");
    expect(readSearch()).toEqual({ ...EMPTY, q: "100%", types: ["skill"], keywords: ["a"] });
  });

  it("does not touch the address of another screen", () => {
    open("#/plugin/beta");
    replaceSearch(FULL);
    expect(window.location.hash).toBe("#/plugin/beta");
  });

  // Safari throws after too many calls; Chrome logs a warning and does nothing.
  it.each([
    ["throws", () => {
      throw new DOMException("Too many calls", "SecurityError");
    }],
    ["silently ignores the call", () => {}],
  ])("keeps the newest state when the browser %s, and stores it later", (_name, refuse) => {
    vi.useFakeTimers();
    try {
      open("#/search");
      const { result } = renderHook(() => useSearch());
      const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(refuse);
      act(() => replaceSearch({ ...EMPTY, q: "rev" }));
      act(() => replaceSearch({ ...EMPTY, q: "review" }));
      expect(result.current.q).toBe("review");
      expect(window.location.hash).toBe("#/search");
      replaceState.mockRestore();
      vi.runAllTimers();
      expect(window.location.hash).toBe("#/search?q=review");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("visitStep", () => {
  it("knows a step that was visited, also after the search state changed", async () => {
    open("#/search");
    expect(visitStep()).toBe(false);
    replaceSearch({ ...EMPTY, q: "review" });
    expect(visitStep()).toBe(true);

    navigate({ screen: "home" });
    expect(visitStep()).toBe(false);
    window.history.back();
    await waitFor(() => expect(readSearch().q).toBe("review"));
    expect(visitStep()).toBe(true);
  });
});
