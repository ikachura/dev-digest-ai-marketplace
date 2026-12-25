import type { EntryPageProps } from "../lib/catalog.tsx";
import { strings } from "../strings.ts";
import type { AgentEntry, SkillEntry } from "../types.ts";

/** First version. */
export function ArtifactPage({ entry }: EntryPageProps<SkillEntry | AgentEntry>) {
  return entry && <h1>{strings.artifact.qualifiedName(entry.plugin, entry.name)}</h1>;
}
