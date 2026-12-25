import { vi } from "vitest";
import type {
  AgentEntry,
  ArtifactBody,
  CatalogIndex,
  Entry,
  PluginBody,
  PluginEntry,
  Release,
  Releases,
  SkillEntry,
  Stats,
} from "../types.ts";

/** The build ID that vitest.config.ts compiles into the page code. */
export const BUILD_ID = "test-build";
export const REPO_URL = "https://github.com/example/sample-marketplace";
export const COMMIT_SHA = "0123456789abcdef0123456789abcdef01234567";

export function makePlugin(over: Partial<PluginEntry> = {}): PluginEntry {
  const name = over.name ?? "alpha-tools";
  return {
    type: "plugin",
    id: `plugin:${name}:${name}`,
    name,
    plugin: name,
    description: `Helps with ${name}.`,
    text: `Documentation of ${name}.`,
    path: `plugins/${name}`,
    body: `bodies/plugin/${name}.json`,
    version: "1.0.0",
    tagged: true,
    status: "approved",
    keywords: ["review"],
    owner: "@example",
    supportChannel: { label: "GitHub issues", url: `${REPO_URL}/issues` },
    lastEval: { date: "2026-01-31", pluginVersion: "1.0.0" },
    networkAccess: { used: false, details: "" },
    secrets: [],
    deprecation: null,
    dependencies: [],
    installCommand: `/plugin install ${name}@dev-digest-ai-marketplace`,
    contents: { skills: [], agents: [], hooks: [], commands: [], mcpServers: [] },
    ...over,
  };
}

export function makeSkill(over: Partial<SkillEntry> = {}): SkillEntry {
  const name = over.name ?? "check-code";
  const plugin = over.plugin ?? "alpha-tools";
  return {
    type: "skill",
    id: `skill:${plugin}:${name}`,
    name,
    plugin,
    description: `Skill ${name}.`,
    text: `Documentation of ${name}.`,
    path: `plugins/${plugin}/skills/${name}/SKILL.md`,
    body: `bodies/skill/${plugin}/${name}.json`,
    files: [],
    userOnly: false,
    ...over,
  };
}

export function makeAgent(over: Partial<AgentEntry> = {}): AgentEntry {
  const name = over.name ?? "code-reader";
  const plugin = over.plugin ?? "alpha-tools";
  return {
    type: "agent",
    id: `agent:${plugin}:${name}`,
    name,
    plugin,
    description: `Agent ${name}.`,
    text: `Documentation of ${name}.`,
    path: `plugins/${plugin}/agents/${name}.md`,
    body: `bodies/agent/${plugin}/${name}.json`,
    model: "sonnet",
    tools: ["Read", "Grep"],
    disallowedTools: [],
    ...over,
  };
}

export function makeRelease(over: Partial<Release> = {}): Release {
  const plugin = over.plugin ?? "alpha-tools";
  return {
    plugin,
    version: "1.0.0",
    date: "2026-01-31",
    tagged: true,
    markdown: "- First release.",
    path: `plugins/${plugin}/CHANGELOG.md`,
    ...over,
  };
}

export function makeBody(entry: PluginEntry): PluginBody;
export function makeBody(entry: SkillEntry | AgentEntry): ArtifactBody;
export function makeBody(entry: Entry): PluginBody | ArtifactBody;
export function makeBody(entry: Entry): PluginBody | ArtifactBody {
  const head = { buildId: BUILD_ID, id: entry.id };
  if (entry.type !== "plugin") {
    return { ...head, doc: { path: entry.path, markdown: `Text of ${entry.name}.` } };
  }
  const doc = (file: string) => ({ path: `${entry.path}/${file}`, markdown: `${file} of ${entry.name}.` });
  return {
    ...head,
    readme: doc("README.md"),
    changelog: doc("CHANGELOG.md"),
    compatibility: doc("COMPATIBILITY.md"),
  };
}

/** Everything the site can request: path without the query -> JSON value. */
export type SiteFiles = Record<string, unknown>;

/** The files of one whole build. Entries default to one plugin with one skill and one agent. */
export function makeSiteFiles(entries: Entry[] = sampleEntries(), releases: Release[] = [makeRelease()]): SiteFiles {
  const index: CatalogIndex = {
    buildId: BUILD_ID,
    schemaVersion: 1,
    builtAt: "2026-02-01T10:00:00.000Z",
    commit: { sha: COMMIT_SHA, short: COMMIT_SHA.slice(0, 7), local: false },
    repoUrl: REPO_URL,
    marketplace: "dev-digest-ai-marketplace",
    entries,
  };
  const total = (type: Entry["type"]) => entries.filter((entry) => entry.type === type).length;
  const stats: Stats = { buildId: BUILD_ID, plugins: total("plugin"), skills: total("skill"), agents: total("agent") };
  const releaseFile: Releases = { buildId: BUILD_ID, items: releases };
  return {
    "index.json": index,
    "releases.json": releaseFile,
    "stats.json": stats,
    ...Object.fromEntries(entries.map((entry) => [entry.body, makeBody(entry)])),
  };
}

export function sampleEntries(): Entry[] {
  const skill = makeSkill();
  const agent = makeAgent();
  const ref = ({ id, name, description }: Entry) => ({ id, name, description });
  const contents = { skills: [ref(skill)], agents: [ref(agent)], hooks: [], commands: [], mcpServers: [] };
  return [makePlugin({ contents }), skill, agent];
}

/**
 * Replaces fetch with answers from `files`; a path that is not there gives 404. The object is read on
 * every request, so a test can change it to publish a new build. Undone after each test.
 */
export function stubSite(files: SiteFiles = makeSiteFiles()) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    const path = String(input).split("?", 1)[0]!;
    return path in files ? Response.json(files[path]) : new Response("Not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
