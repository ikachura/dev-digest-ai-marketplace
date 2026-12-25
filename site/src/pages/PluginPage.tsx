import type { EntryPageProps } from "../lib/catalog.tsx";
import type { PluginEntry } from "../types.ts";

/** First version. */
export function PluginPage({ entry }: EntryPageProps<PluginEntry>) {
  return entry && <h1>{entry.name}</h1>;
}
