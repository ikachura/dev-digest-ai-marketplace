import { useMemo, useSyncExternalStore } from "react";
import type { EntryType, Status } from "../types.ts";

export interface SearchState {
  q: string;
  types: EntryType[];
  statuses: Status[];
  plugins: string[];
  keywords: string[];
}

export type Route =
  | { screen: "home" }
  /** `search` is only for making links; read the current state with useSearch(). */
  | { screen: "search"; search?: Partial<SearchState> }
  | { screen: "plugin"; name: string }
  | { screen: "artifact"; id: string }
  | { screen: "whats-new" }
  | { screen: "getting-started" }
  | { screen: "not-found" };

const TYPES: readonly EntryType[] = ["plugin", "skill", "agent"];
const STATUSES: readonly Status[] = ["experimental", "approved", "deprecated"];
const RETRY_MS = 1000;

/** Newest search address while the browser refuses to store it (Safari limits replaceState calls). */
let unsaved: { hash: string; timer: number } | null = null;
const listeners = new Set<() => void>();

function currentHash(): string {
  return unsaved?.hash ?? window.location.hash;
}

function dropUnsaved(): void {
  if (unsaved) window.clearTimeout(unsaved.timer);
  unsaved = null;
}

function onAddressChange(): void {
  dropUnsaved();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    // popstate comes before the browser restores the scroll position, so the old screen is back in time.
    window.addEventListener("popstate", onAddressChange);
    window.addEventListener("hashchange", onAddressChange);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("popstate", onAddressChange);
      window.removeEventListener("hashchange", onAddressChange);
      dropUnsaved();
    }
  };
}

function encodeSegment(value: string): string {
  return encodeURIComponent(value).replaceAll("%3A", ":");
}

function searchQuery(state: Partial<SearchState>): string {
  const params = new URLSearchParams();
  if (state.q) params.append("q", state.q);
  for (const type of state.types ?? []) params.append("type", type);
  for (const status of state.statuses ?? []) params.append("status", status);
  for (const plugin of state.plugins ?? []) params.append("plugin", plugin);
  for (const keyword of state.keywords ?? []) params.append("keyword", keyword);
  const query = params.toString();
  return query && `?${query}`;
}

/** Address of a screen, for `href` attributes. */
export function href(route: Route): string {
  switch (route.screen) {
    case "home":
      return "#/";
    case "search":
      return `#/search${searchQuery(route.search ?? {})}`;
    case "plugin":
      return `#/plugin/${encodeSegment(route.name)}`;
    case "artifact":
      return `#/artifact/${encodeSegment(route.id)}`;
    case "whats-new":
    case "getting-started":
    case "not-found":
      return `#/${route.screen}`;
  }
}

/** Opens a screen as a new step of the browser history. */
export function navigate(route: Route): void {
  window.location.hash = href(route);
}

const NOT_FOUND: Route = { screen: "not-found" };

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?", 1)[0]!;
  if (path === "" || path === "/") return { screen: "home" };

  let segments: string[];
  try {
    segments = path.split("/").map(decodeURIComponent);
  } catch {
    return NOT_FOUND; // broken %-sequence
  }
  const [root, screen, value, ...rest] = segments;
  if (root !== "" || rest.length > 0) return NOT_FOUND;

  if (value === undefined) {
    if (screen === "search" || screen === "whats-new" || screen === "getting-started") return { screen };
    return NOT_FOUND;
  }
  if (value === "") return NOT_FOUND;
  if (screen === "plugin") return { screen, name: value };
  if (screen === "artifact") return { screen, id: value };
  return NOT_FOUND;
}

function parseSearch(hash: string): SearchState {
  const start = hash.indexOf("?");
  const params = new URLSearchParams(start < 0 ? "" : hash.slice(start + 1));
  const values = (name: string) => [...new Set(params.getAll(name).filter(Boolean))];
  return {
    q: params.get("q") ?? "",
    types: TYPES.filter((type) => values("type").includes(type)),
    statuses: STATUSES.filter((status) => values("status").includes(status)),
    plugins: values("plugin"),
    keywords: values("keyword"),
  };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, currentHash);
  return useMemo(() => parseRoute(hash), [hash]);
}

/** Query and filters of the address. Plugins and keywords may name values that the index does not have. */
export function useSearch(): SearchState {
  const hash = useSyncExternalStore(subscribe, currentHash);
  return useMemo(() => parseSearch(hash), [hash]);
}

/** The same as useSearch(), for code outside of rendering. */
export function readSearch(): SearchState {
  return parseSearch(currentHash());
}

/** Changes the query and filters in the address without a new history step. Does nothing on other screens. */
export function replaceSearch(state: SearchState): void {
  if (parseRoute(currentHash()).screen !== "search") return;
  dropUnsaved();
  store(href({ screen: "search", search: state }));
  for (const listener of listeners) listener();
}

function store(hash: string): void {
  try {
    window.history.replaceState(window.history.state, "", hash);
    // Safari throws when there are too many calls; Chrome only logs a warning and ignores the call.
    if (window.location.hash !== new URL(hash, window.location.href).hash) throw new Error("The address did not change");
    unsaved = null;
  } catch {
    unsaved = { hash, timer: window.setTimeout(() => store(hash), RETRY_MS) };
  }
}

/**
 * Marks the current history step as visited and tells whether it already was, which means that the user
 * came back to it. Link clicks and Back fire the same events, so the events cannot tell.
 */
export function visitStep(): boolean {
  const state = window.history.state as { visited?: boolean } | null;
  if (state?.visited) return true;
  try {
    window.history.replaceState({ ...state, visited: true }, "");
  } catch {
    // Same limit as in store(); coming back will then start at the top.
  }
  return false;
}
