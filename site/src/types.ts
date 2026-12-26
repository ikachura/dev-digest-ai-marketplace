/** Shapes of the files that scripts/build-index.mjs writes to site/public/. */
export type EntryType = "plugin" | "skill" | "agent";
export type Status = "experimental" | "approved" | "deprecated";
export type Doc = { path: string; markdown: string };            // path from the repo root
export type ComponentRef = { id: string; name: string; description: string };

export interface Build { buildId: string }
export interface CatalogIndex extends Build {
  schemaVersion: 1;
  builtAt: string;                                               // ISO
  commit: { sha: string; short: string; local: boolean };        // local = uncommitted changes
  repoUrl: string; marketplace: string;
  entries: Entry[];
}
interface EntryBase {
  id: string; name: string; plugin: string; description: string;
  text: string;                                                  // plain documentation text for search
  path: string;                                                  // directory or file in the repo
  body: string;                                                  // e.g. "bodies/skill/p/n.json"
}
export interface PluginEntry extends EntryBase {
  type: "plugin";
  version: string; tagged: boolean; status: Status; keywords: string[];
  owner: string | null; supportChannel: { label: string; url: string } | null;
  lastEval: { date: string; pluginVersion: string } | null;
  networkAccess: { used: boolean; details: string };
  secrets: { name: string; purpose: string; required: boolean }[];                      // [] = none
  deprecation: { notice: string; replacement: string | null } | null;
  dependencies: { name: string; range: string | null; inCatalog: boolean }[];
  installCommand: string;
  contents: {
    skills: ComponentRef[]; agents: ComponentRef[];
    hooks: { event: string; matcher: string | null; command: string }[];
    commands: string[]; mcpServers: string[];
  };
}
export interface SkillEntry extends EntryBase { type: "skill"; files: string[]; userOnly: boolean }
export interface AgentEntry extends EntryBase {
  type: "agent"; model: string | null; tools: string[] | null; disallowedTools: string[];
}
export type Entry = PluginEntry | SkillEntry | AgentEntry;

export interface Release { plugin: string; version: string; date: string | null; tagged: boolean; markdown: string; path: string }
export interface Releases extends Build { items: Release[] }     // already in the order of S5-34
export interface Stats extends Build { plugins: number; skills: number; agents: number }
export interface PluginBody extends Build { id: string; readme: Doc | null; changelog: Doc | null; compatibility: Doc | null }
export interface ArtifactBody extends Build { id: string; doc: Doc }
