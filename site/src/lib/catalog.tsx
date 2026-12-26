import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  ArtifactBody,
  Build,
  CatalogIndex,
  Entry,
  PluginBody,
  PluginEntry,
  Releases,
  Stats,
} from "../types.ts";

export interface Catalog {
  index: CatalogIndex;
  releases: Releases;
  stats: Stats;
  byId: ReadonlyMap<string, Entry>;
  pluginByName: ReadonlyMap<string, PluginEntry>;
}

interface Loading { status: "loading" }
interface Failed { status: "error"; retry: () => void }
/** The page code and the data come from different builds. */
interface Updated { status: "updated"; reload: () => void }

export type CatalogState = Loading | Failed | Updated | { status: "ready"; catalog: Catalog };
export type CatalogProblemState = Failed | Updated;
export type BodyOf<E extends Entry> = E extends PluginEntry ? PluginBody : ArtifactBody;
export type BodyState<B> = Loading | Failed | Updated | { status: "ready"; body: B };

/** Props of a page for one entry; both are null while the catalog loads. */
export type EntryPageProps<E extends Entry> = { catalog: Catalog; entry: E } | { catalog: null; entry: null };

type Loaded<T> = { kind: "ok"; data: T } | { kind: "other-build" } | { kind: "failed" };

async function load<T extends Build>(path: string, signal: AbortSignal): Promise<Loaded<T>> {
  try {
    const response = await fetch(`${path}?v=${encodeURIComponent(__BUILD_ID__)}`, { cache: "no-cache", signal });
    if (!response.ok) return { kind: "failed" };
    const data = (await response.json()) as Partial<T> | null;
    if (typeof data?.buildId !== "string") return { kind: "failed" };
    return data.buildId === __BUILD_ID__ ? { kind: "ok", data: data as T } : { kind: "other-build" };
  } catch {
    return { kind: "failed" };
  }
}

type CatalogResult = { kind: "ok"; catalog: Catalog } | { kind: "other-build" } | { kind: "failed" };

async function loadCatalog(signal: AbortSignal): Promise<CatalogResult> {
  const [index, releases, stats] = await Promise.all([
    load<CatalogIndex>("index.json", signal),
    load<Releases>("releases.json", signal),
    load<Stats>("stats.json", signal),
  ]);
  if (index.kind === "ok" && releases.kind === "ok" && stats.kind === "ok") {
    const entries = index.data.entries;
    const plugins = entries.filter((entry) => entry.type === "plugin");
    return {
      kind: "ok",
      catalog: {
        index: index.data,
        releases: releases.data,
        stats: stats.data,
        byId: new Map(entries.map((entry) => [entry.id, entry])),
        pluginByName: new Map(plugins.map((plugin) => [plugin.name, plugin])),
      },
    };
  }
  // A file can also be missing because a newer build replaced it, so another build wins over a failure.
  const otherBuild = [index, releases, stats].some((file) => file.kind === "other-build");
  return { kind: otherBuild ? "other-build" : "failed" };
}

async function loadBody<E extends Entry>(entry: E, signal: AbortSignal): Promise<Loaded<BodyOf<E>>> {
  const body = await load<BodyOf<E>>(entry.body, signal);
  if (body.kind === "ok" && body.data.id !== entry.id) return { kind: "failed" };
  if (body.kind !== "failed" || signal.aborted) return body;
  // The text may be gone because the site was published again.
  const index = await load<CatalogIndex>("index.json", signal);
  return index.kind === "other-build" ? index : body;
}

async function reloadSite(): Promise<void> {
  try {
    // Refreshes the cached page first: it names the page code of the new build.
    await fetch(window.location.href.split("#", 1)[0]!, { cache: "reload" });
  } catch {
    // Reloading is still the best next step.
  }
  window.location.reload();
}

function reload(): void {
  void reloadSite();
}

interface CatalogContextValue {
  state: CatalogState;
  reportOtherBuild: () => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

function useCatalogContext(): CatalogContextValue {
  const value = useContext(CatalogContext);
  if (!value) throw new Error("useCatalog and useBody need a CatalogProvider");
  return value;
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<CatalogResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalog(controller.signal).then((loaded) => {
      if (!controller.signal.aborted) setResult(loaded);
    });
    return () => controller.abort();
  }, [attempt]);

  const reportOtherBuild = useCallback(() => setResult({ kind: "other-build" }), []);

  const value = useMemo<CatalogContextValue>(() => {
    const retry = () => {
      setResult(null);
      setAttempt((count) => count + 1);
    };
    return { state: toCatalogState(result, retry), reportOtherBuild };
  }, [result, reportOtherBuild]);

  return <CatalogContext value={value}>{children}</CatalogContext>;
}

function toCatalogState(result: CatalogResult | null, retry: () => void): CatalogState {
  if (!result) return { status: "loading" };
  if (result.kind === "ok") return { status: "ready", catalog: result.catalog };
  return result.kind === "other-build" ? { status: "updated", reload } : { status: "error", retry };
}

export function useCatalog(): CatalogState {
  return useCatalogContext().state;
}

/** Loads the documentation text of the entry on the screen. Another build changes the whole catalog to "updated". */
export function useBody<E extends Entry>(entry: E): BodyState<BodyOf<E>> {
  const { reportOtherBuild } = useCatalogContext();
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ entry: E; attempt: number; result: Loaded<BodyOf<E>> } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadBody(entry, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setAnswer({ entry, attempt, result });
      if (result.kind === "other-build") reportOtherBuild();
    });
    return () => controller.abort();
  }, [entry, attempt, reportOtherBuild]);

  // An answer for another entry or an earlier attempt is not shown, not even for one frame.
  if (!answer || answer.entry !== entry || answer.attempt !== attempt) return { status: "loading" };
  const { result } = answer;
  if (result.kind === "ok") return { status: "ready", body: result.data };
  if (result.kind === "other-build") return { status: "updated", reload };
  return { status: "error", retry: () => setAttempt((count) => count + 1) };
}

/** GitHub address of a file ("blob") or directory ("tree") at the catalog commit. */
export function sourceUrl(index: CatalogIndex, path: string, kind: "blob" | "tree"): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${index.repoUrl}/${kind}/${index.commit.sha}/${encoded}`;
}

export function commitUrl(index: CatalogIndex): string {
  return `${index.repoUrl}/commit/${index.commit.sha}`;
}
