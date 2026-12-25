import { describe, expect, it } from "vitest";
import type { AgentEntry, Entry, PluginEntry, SkillEntry } from "../types";
import { splitHighlights } from "./highlight";
import { facets, getSearch, type Filters } from "./search";

const NO_FILTERS: Filters = { types: [], statuses: [], plugins: [], keywords: [] };

function plugin(name: string, rest: Partial<PluginEntry> = {}): PluginEntry {
  return {
    type: "plugin", id: `plugin:${name}:${name}`, name, plugin: name, description: "", text: "",
    path: `plugins/${name}`, body: `bodies/plugin/${name}.json`,
    version: "1.0.0", tagged: true, status: "approved", keywords: [], owner: null, supportChannel: null,
    lastEval: null, networkAccess: { used: false, details: "" }, secrets: [], deprecation: null, dependencies: [],
    installCommand: `/plugin install ${name}@market`,
    contents: { skills: [], agents: [], hooks: [], commands: [], mcpServers: [] },
    ...rest,
  };
}

function skill(name: string, rest: Partial<SkillEntry> = {}): SkillEntry {
  const owner = rest.plugin ?? "tools";
  return {
    type: "skill", id: `skill:${owner}:${name}`, name, plugin: owner, description: "", text: "",
    path: `plugins/${owner}/skills/${name}`, body: `bodies/skill/${owner}/${name}.json`,
    files: [], userOnly: false,
    ...rest,
  };
}

function agent(name: string, rest: Partial<AgentEntry> = {}): AgentEntry {
  const owner = rest.plugin ?? "tools";
  return {
    type: "agent", id: `agent:${owner}:${name}`, name, plugin: owner, description: "", text: "",
    path: `plugins/${owner}/agents/${name}.md`, body: `bodies/agent/${owner}/${name}.json`,
    model: null, tools: null, disallowedTools: [],
    ...rest,
  };
}

const names = (entries: Entry[], query: string, filters: Partial<Filters> = {}) =>
  getSearch(entries)(query, { ...NO_FILTERS, ...filters }).map((hit) => hit.entry.name);

describe("fields (S5-7)", () => {
  const entries = [
    plugin("alpha", { keywords: ["quality"], description: "Checks things", text: "Readme about gardens" }),
    skill("beta", { plugin: "alpha", text: "Skill about rivers" }),
    agent("gamma", { plugin: "alpha", text: "Agent about mountains" }),
  ];

  it.each([
    ["name", "alpha", "alpha"],
    ["description", "checks", "alpha"],
    ["plugin text", "gardens", "alpha"],
    ["skill text", "rivers", "beta"],
    ["agent text", "mountains", "gamma"],
  ])("finds an entry by its %s", (_field, query, expected) => {
    expect(names(entries, query)).toEqual([expected]);
  });

  it("searches keywords for the plugin only, not for its skills and agents", () => {
    expect(names(entries, "quality")).toEqual(["alpha"]);
  });
});

describe("matching (S5-8)", () => {
  const entries = [skill("architecture-review"), skill("plan")];

  it("ignores letter case", () => {
    expect(names(entries, "ARCHITECTURE")).toEqual(["architecture-review"]);
  });

  it("matches the beginning of a word but not its middle", () => {
    expect(names(entries, "arch")).toEqual(["architecture-review"]);
    expect(names(entries, "tecture")).toEqual([]);
  });

  it.each([
    ["wrong", "architacture"],
    ["missing", "architecure"],
    ["extra", "architeccture"],
    ["wrong first", "erchitecture"],
  ])("accepts one %s letter", (_kind, query) => {
    expect(names(entries, query)).toEqual(["architecture-review"]);
  });

  it("does not accept two mistakes", () => {
    expect(names(entries, "erchitacture")).toEqual([]);
  });

  it("accepts a mistake from five letters on", () => {
    const words = [skill("tests"), skill("test")];
    expect(names(words, "tesps")).toEqual(["tests"]);
    expect(names(words, "tesp")).toEqual([]);
  });
});

describe("query words (S5-9)", () => {
  const entries = [
    skill("one", { description: "review code" }),
    skill("two", { description: "code for the need of a team" }),
    skill("three", { description: "garden" }),
  ];

  it("returns entries that match at least one word", () => {
    expect(names(entries, "review garden").sort()).toEqual(["one", "three"]);
  });

  it("ignores the small words when there are others", () => {
    expect(names(entries, "I need a review for the garden with an of in to").sort()).toEqual(["one", "three"]);
  });

  it("searches the small words when there is nothing else", () => {
    expect(names(entries, "for the")).toEqual(["two"]);
  });

  it("finds nothing for a query without letters or digits", () => {
    expect(names(entries, "?!")).toEqual([]);
  });
});

describe("order (S5-10)", () => {
  it("puts the exact name first, also before entries that match far more often", () => {
    const entries = [
      skill("review-review", { description: "review review", text: "review ".repeat(50) }),
      skill("review", { text: "long text ".repeat(200) }),
    ];
    expect(names(entries, " Review ")).toEqual(["review", "review-review"]);
  });

  it("puts entries with every word before entries with some of them", () => {
    const entries = [
      skill("react-react", { description: "react react" }),
      skill("other", { text: "notes on testing and, much later, on react" }),
    ];
    expect(names(entries, "react testing")).toEqual(["other", "react-react"]);
  });

  it("prefers name, then keywords, then description, then text", () => {
    const entries = [
      plugin("d-text", { text: "react" }),
      plugin("c-description", { description: "react" }),
      plugin("b-keywords", { keywords: ["react"] }),
      plugin("a-long-name-that-ends-with-react"),
    ];
    expect(names(entries, "react")).toEqual([
      "a-long-name-that-ends-with-react", "b-keywords", "c-description", "d-text",
    ]);
  });

  it('puts "react" in a name before many "react" in a text', () => {
    const entries = [
      skill("aaa", { text: "react ".repeat(500) }),
      skill("zzz-react-guide", { description: "Something long about other subjects entirely", text: "words ".repeat(900) }),
    ];
    expect(names(entries, "react")).toEqual(["zzz-react-guide", "aaa"]);
  });

  it("understands a whole sentence", () => {
    const entries = [
      skill("diagram", { description: "Draws a diagram for a document" }),
      skill("architecture-review", { description: "Review the architecture of a change" }),
      skill("review-plan", { description: "Review a plan" }),
    ];
    expect(names(entries, "I need to review the architecture of a change")[0]).toBe("architecture-review");
  });
});

describe("empty query and filters (S5-11, S5-12)", () => {
  const entries = [
    agent("zed", { plugin: "beta" }),
    skill("mid", { plugin: "beta" }),
    skill("early", { plugin: "alpha" }),
    plugin("beta", { status: "experimental", keywords: ["sdd", "plan"] }),
    plugin("alpha", { status: "approved", keywords: ["react", "plan"] }),
  ];

  it("shows everything: plugins, skills, agents, each by name", () => {
    expect(names(entries, "  ")).toEqual(["alpha", "beta", "early", "mid", "zed"]);
  });

  it("widens inside one filter and narrows across filters", () => {
    expect(names(entries, "", { types: ["skill", "agent"] })).toEqual(["early", "mid", "zed"]);
    expect(names(entries, "", { types: ["skill", "agent"], plugins: ["beta"] })).toEqual(["mid", "zed"]);
  });

  it("gives skills and agents the status and keywords of their plugin", () => {
    expect(names(entries, "", { statuses: ["experimental"] })).toEqual(["beta", "mid", "zed"]);
    expect(names(entries, "", { keywords: ["react"] })).toEqual(["alpha", "early"]);
    expect(names(entries, "", { keywords: ["react", "sdd"] })).toHaveLength(5);
  });

  it("filters the results of a query too", () => {
    expect(names(entries, "mid early", { plugins: ["alpha"] })).toEqual(["early"]);
  });

  it("lists the filter values that exist", () => {
    expect(facets(entries)).toEqual({
      types: ["plugin", "skill", "agent"],
      statuses: ["approved", "experimental"],
      plugins: ["alpha", "beta"],
      keywords: ["plan", "react", "sdd"],
    });
    expect(facets([])).toEqual({ types: [], statuses: [], plugins: [], keywords: [] });
  });
});

describe("terms for highlighting (S5-16)", () => {
  const entries = [skill("architecture-review", { description: "Architecture checks" })];

  it.each(["architecture", "archit", "architacture"])('marks the word that "%s" matched', (query) => {
    const [hit] = getSearch(entries)(query, NO_FILTERS);
    const marked = splitHighlights(hit.entry.description, hit.terms).filter((part) => part.hit);
    expect(marked.map((part) => part.text)).toEqual(["Architecture"]);
  });
});

it("builds the index once per list of entries", () => {
  const entries = [skill("one")];
  expect(getSearch(entries)).toBe(getSearch(entries));
  expect(getSearch([...entries])).not.toBe(getSearch(entries));
});

it("answers within 200 ms with 500 entries of about 8 KB (Speed)", () => {
  // Repeatable pseudo-random text: a few words are frequent and many are rare, as in real documents.
  let seed = 42;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const syllables = "re act arch tec ture plan test ing spec code view ment form data base sto ra ge con fig".split(" ");
  const vocabulary = Array.from({ length: 12000 }, () =>
    Array.from({ length: 1 + Math.floor(random() * 4) }, () => syllables[Math.floor(random() * syllables.length)]).join(""),
  );
  const words = (count: number) =>
    Array.from({ length: count }, () => vocabulary[Math.floor(vocabulary.length * random() ** 3)]).join(" ");
  const entries = Array.from({ length: 500 }, (_, i) =>
    skill(`${words(2).replace(" ", "-")}-${i}`, { description: words(25), text: words(2000).slice(0, 8192) }),
  );

  const buildStart = performance.now();
  const search = getSearch(entries);
  const build = performance.now() - buildStart;

  const queries = [
    "r", "re", "a", "s", "c", "react", "architecture", "architacture", "test plan spec",
    "I need to review the architecture of a change with tests and data storage config", "for the", "a i to in of",
  ];
  const times = queries.map((query) => {
    const start = performance.now();
    search(query, NO_FILTERS);
    return { query, ms: performance.now() - start };
  });
  const slowest = times.reduce((a, b) => (b.ms > a.ms ? b : a));
  console.log(`index: ${build.toFixed(0)} ms; slowest query: ${slowest.ms.toFixed(1)} ms ("${slowest.query}")`);
  expect(slowest.ms).toBeLessThan(200);
}, 30_000);
