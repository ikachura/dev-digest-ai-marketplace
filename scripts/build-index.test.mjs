import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { catalogFile, git, makeSampleRepo, writeFiles } from "./build-index.fixture.mjs";

const SCRIPT = fileURLToPath(new URL("./build-index.mjs", import.meta.url));
const MARKET = ".claude-plugin/marketplace.json";
const KIT = "plugins/review-kit";
const OUTPUTS = ["bodies", "index.json", "releases.json", "stats.json"];

let base;
let sample;
before(() => {
  base = mkdtempSync(join(tmpdir(), "build-index-"));
  sample = makeSampleRepo(join(base, "sample"));
});
after(() => rmSync(base, { recursive: true, force: true }));

/** A private copy of the sample repository, with changes that are committed. */
function repo(change) {
  const root = join(mkdtempSync(join(base, "case-")), "repo");
  cpSync(sample, root, { recursive: true });
  if (change) {
    if (typeof change === "function") change(root);
    else writeFiles(root, change);
    git(root, "add", "--all");
    git(root, "commit", "--quiet", "--allow-empty", "--message", "Change");
  }
  return root;
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const editJson = (root, path, edit) => {
  const data = readJson(join(root, path));
  edit(data);
  writeFiles(root, { [path]: data });
};

/** Runs the script as a user does. CI is removed, because these tests also run in CI. */
function build(root, { env = {}, out = join(root, "..", "out") } = {}) {
  const { CI: _, ...rest } = process.env;
  return new Promise((done) => {
    execFile(process.execPath, [SCRIPT, "--root", root, "--out", out], { env: { ...rest, ...env } }, (error, stdout, stderr) => {
      done({
        code: error ? error.code : 0, stdout, stderr, out,
        json: (path) => readJson(join(out, path)),
        entry: (id) => readJson(join(out, "index.json")).entries.find((item) => item.id === id),
        lines: (level) => stderr.split("\n").filter((line) => line.startsWith(`${level} `)),
      });
    });
  });
}

async function built(change, options) {
  const result = await build(repo(change), options);
  assert.equal(result.code, 0, result.stderr);
  return result;
}

/** The build stops with "ERROR <file>: <reason>" and leaves the output folder as it was. */
async function stops(root, file, reason, options) {
  const out = join(root, "..", "out");
  writeFiles(out, { "index.json": "old", "bodies/old.json": "old", "theme-init.js": "keep" });
  const result = await build(root, { ...options, out });
  assert.equal(result.code, 1, `expected a stop, got: ${result.stdout}${result.stderr}`);
  const errors = result.lines("ERROR");
  assert.ok(errors.some((line) => line.startsWith(`ERROR ${file}: `) && reason.test(line)), `${file} ${reason} not in:\n${result.stderr}`);
  assert.deepEqual(readdirSync(out).sort(), ["bodies", "index.json", "theme-init.js"]);
  assert.deepEqual(readdirSync(join(out, "bodies")), ["old.json"]);
  assert.equal(readFileSync(join(out, "index.json"), "utf8"), "old");
}

const skill = (frontmatter, body = "Text.\n") => `---\n${frontmatter}\n---\n\n${body}`;

describe("outputs", { concurrency: true }, () => {
  it("writes four outputs of one build for the listed plugins", async () => {
    const root = repo();
    const result = await build(root);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(readdirSync(result.out).sort(), OUTPUTS);

    const index = result.json("index.json");
    const { buildId, entries } = index;
    const head = git(root, "rev-parse", "HEAD").trim();
    assert.deepEqual(index.commit, { sha: head, short: head.slice(0, 7), local: false });
    assert.ok(buildId.startsWith(`${head.slice(0, 7)}-`));
    assert.equal(result.json("releases.json").buildId, buildId);

    const count = (type) => entries.filter((entry) => entry.type === type).length;
    assert.deepEqual(result.json("stats.json"), { buildId, plugins: count("plugin"), skills: count("skill"), agents: count("agent") });
    assert.deepEqual([count("plugin"), count("skill"), count("agent")], [4, 4, 2]);
    assert.ok(!entries.some((entry) => entry.plugin === "unlisted"));

    const bodies = readdirSync(join(result.out, "bodies"), { recursive: true }).filter((path) => path.endsWith(".json"));
    assert.equal(bodies.length, entries.length);
    for (const entry of entries) {
      const body = result.json(entry.body);
      assert.deepEqual([body.buildId, body.id], [buildId, entry.id]);
    }
  });

  it("reads all facts of a complete plugin", async () => {
    const result = await built();
    const plugin = result.entry("plugin:review-kit:review-kit");
    assert.equal(plugin.installCommand, "/plugin install review-kit@dev-digest-ai-marketplace");
    assert.equal(plugin.owner, "@review-team, @sample-owner");
    assert.deepEqual(plugin.lastEval, { date: "2026-03-02", pluginVersion: "1.9.0" });
    assert.deepEqual(plugin.dependencies, [
      { name: "planning-kit", range: "^1.0.0", inCatalog: true },
      { name: "outside-tools@other-marketplace", range: null, inCatalog: false },
    ]);
    assert.deepEqual(plugin.contents.skills.map((item) => item.id), ["skill:review-kit:code-review", "skill:review-kit:react"]);
    assert.deepEqual(plugin.contents.agents.map((item) => item.name), ["bug-hunter"]);
    assert.deepEqual(plugin.contents.hooks, [
      { event: "PreToolUse", matcher: "Bash", command: 'sh "${CLAUDE_PLUGIN_ROOT}/hooks/guard.sh"' },
      { event: "SessionStart", matcher: null, command: "echo ready" },
    ]);
    assert.deepEqual(plugin.contents.commands, ["report:short", "review"]);
    assert.deepEqual(plugin.contents.mcpServers, ["review-server"]);
    const body = result.json(plugin.body);
    assert.equal(body.compatibility.path, `${KIT}/COMPATIBILITY.md`);
    assert.match(body.readme.markdown, /<!-- hidden note/);

    assert.deepEqual(result.entry("plugin:old-notes:old-notes").deprecation, {
      notice: "This plugin gets no more updates.", replacement: "planning-kit",
    });
  });

  it("reads a skill and an agent", async () => {
    const result = await built();
    const review = result.entry("skill:review-kit:code-review");
    assert.deepEqual(review.files, ["references/checklist.md", "scripts/diff.sh"]);
    assert.equal(review.userOnly, true);
    assert.equal(result.entry("skill:review-kit:react").userOnly, false);
    assert.ok(result.json(review.body).doc.markdown.startsWith("# Code review"));

    const agent = result.entry("agent:review-kit:bug-hunter");
    assert.equal(agent.model, "sonnet");
    assert.deepEqual(agent.tools, ["Read", "Grep", "Bash(git log:*, git diff:*)"]);
    assert.deepEqual(agent.disallowedTools, ["Edit", "Write"]);
    const open = result.entry("agent:planning-kit:planner");
    assert.deepEqual([open.model, open.tools, open.disallowedTools], [null, null, []]);
  });

  it("makes search text without markup and comments, with code", async () => {
    const { text } = (await built()).entry("plugin:review-kit:review-kit");
    for (const part of ["reports only problems", "git diff main...HEAD <!-- kept in code -->", "<branch>", "fast fewer checks", "the guide"]) {
      assert.ok(text.includes(part), `${part} not in: ${text}`);
    }
    for (const part of ["internalcomment", "```", "**", "](", "example.com", "| ---"]) assert.ok(!text.includes(part), part);
  });

  it("replaces only its own files", async () => {
    const root = repo();
    const out = join(root, "..", "out");
    writeFiles(out, { "theme-init.js": "keep", "index.json": "old", "bodies/plugin/gone.json": "old" });
    const result = await build(root, { out });
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(readdirSync(out).sort(), [...OUTPUTS, "theme-init.js"]);
    assert.ok(!existsSync(join(out, "bodies/plugin/gone.json")));
  });

  it("works with an empty plugin list", async () => {
    const result = await built({ [MARKET]: { name: "empty-market", plugins: [] } });
    assert.deepEqual(result.json("index.json").entries, []);
    assert.deepEqual(result.json("releases.json").items, []);
    const { buildId: _, ...stats } = result.json("stats.json");
    assert.deepEqual(stats, { plugins: 0, skills: 0, agents: 0 });
    assert.deepEqual(readdirSync(join(result.out, "bodies")), []);
  });

  it("gives equal names in two plugins different IDs", async () => {
    const { entries } = (await built()).json("index.json");
    assert.deepEqual(entries.filter((entry) => entry.name === "code-review").map((entry) => entry.id),
      ["skill:planning-kit:code-review", "skill:review-kit:code-review"]);
  });

  it("reads dependencies as text, name@marketplace and object, and servers without a wrapper", async () => {
    const result = await built((root) => {
      editJson(root, `${KIT}/.claude-plugin/plugin.json`, (data) => {
        data.dependencies = ["planning-kit", "old-notes@dev-digest-ai-marketplace", { name: "planning-kit", marketplace: "other" }, "unlisted"];
      });
      writeFiles(root, { [`${KIT}/.mcp.json`]: { zeta: { command: "z" }, alpha: { url: "https://example.com" } } });
    });
    const plugin = result.entry("plugin:review-kit:review-kit");
    assert.deepEqual(plugin.dependencies.map((item) => [item.name, item.inCatalog]),
      [["planning-kit", true], ["old-notes", true], ["planning-kit@other", false], ["unlisted", false]]);
    assert.deepEqual(plugin.contents.mcpServers, ["alpha", "zeta"]);
  });

  it("takes the last matching line of CODEOWNERS, otherwise the author", async () => {
    const owner = async (codeowners, extra = {}) => (await built((root) => {
      rmSync(join(root, "CODEOWNERS"));
      writeFiles(root, { ...(codeowners === null ? {} : { ".github/CODEOWNERS": codeowners }), ...extra });
    })).entry("plugin:review-kit:review-kit").owner;
    assert.deepEqual(await Promise.all([
      owner("/plugins/review-kit/ @first\n* @last\n"),
      owner("* @all\n/plugins/*/ @teams\n/plugins/planning-kit/ @other\n*.md @docs\n"),
      owner("* @all\nplugins/** @deep\n/plugins/* @direct-files\n/* @root-files\n"),
      owner("* @all\n/plugins/review-kit/ # nobody\n"),
      owner(null),
      owner("* @github\n", { "docs/CODEOWNERS": "* @docs\n" }),
    ]), ["@last", "@teams", "@deep", "sample", "sample", "@github"]);
  });
});

describe("files that stop the build", { concurrency: true }, () => {
  const manifest = `${KIT}/.claude-plugin/plugin.json`;
  const catalog = `${KIT}/catalog.json`;
  const hooks = `${KIT}/hooks/hooks.json`;
  const skillFile = `${KIT}/skills/react/SKILL.md`;
  const agentFile = `${KIT}/agents/bug-hunter.md`;
  const remove = (path) => (root) => rmSync(join(root, path));
  const edit = (path, change) => (root) => editJson(root, path, change);
  const cases = [
    ["marketplace.json is missing", remove(MARKET), MARKET, /missing/],
    ["marketplace.json is not JSON", { [MARKET]: "{" }, MARKET, /not valid JSON/],
    ["marketplace.json has no plugin list", { [MARKET]: { name: "x" } }, MARKET, /"plugins"/],
    ["a listed plugin has no folder", edit(MARKET, (d) => d.plugins.push({ name: "ghost", source: "./plugins/ghost" })), "plugins/ghost", /missing/],
    ["a listed plugin is in another repository", edit(MARKET, (d) => { d.plugins[0].source = { source: "github", repo: "a/b" }; }), MARKET, /in this repository/],
    ["a source is the root", edit(MARKET, (d) => { d.plugins[0].source = "./"; }), MARKET, /must be ".\/plugins\/review-kit"/],
    ["a source is ./docs", edit(MARKET, (d) => { d.plugins[0].source = "./docs"; }), MARKET, /must be ".\/plugins\/review-kit"/],
    ["a source is another plugin's folder", edit(MARKET, (d) => { d.plugins[0].source = "./plugins/planning-kit"; }), MARKET, /must be/],
    ["a source leaves the repository", edit(MARKET, (d) => { d.plugins[0].source = "./../x/plugins/review-kit"; }), MARKET, /must be/],
    ["a plugin name is a path", edit(MARKET, (d) => { d.plugins[0].name = "../x"; }), MARKET, /name "\.\.\/x"/],
    ["a plugin is listed twice", edit(MARKET, (d) => d.plugins.push(d.plugins[0])), KIT, /same ID/],
    ["the marketplace sets custom components", edit(MARKET, (d) => { d.plugins[0].skills = "./more"; }), MARKET, /"skills"/],
    ["a manifest is missing", remove(manifest), manifest, /missing/],
    ["a manifest is not JSON", { [manifest]: "[1" }, manifest, /not valid JSON/],
    ["a manifest is not UTF-8", (root) => writeFileSync(join(root, manifest), Buffer.from([0x7b, 0xff, 0x7d])), manifest, /UTF-8/],
    ["a manifest has another name", edit(manifest, (d) => { d.name = "other"; }), manifest, /"name"/],
    ["a manifest has no version", edit(manifest, (d) => { delete d.version; }), manifest, /"version"/],
    ["a manifest has no description", edit(manifest, (d) => { delete d.description; }), manifest, /"description"/],
    ["a manifest sets custom paths", edit(manifest, (d) => { d.agents = "./team"; }), manifest, /"agents"/],
    ["a manifest has unreadable dependencies", edit(manifest, (d) => { d.dependencies = [{ version: "1" }]; }), manifest, /"dependencies"/],
    ["catalog.json is missing", remove(catalog), catalog, /missing/],
    ["catalog.json is not JSON", { [catalog]: "nope" }, catalog, /not valid JSON/],
    ["catalog.json has an unknown status", { [catalog]: catalogFile({ status: "great" }) }, catalog, /"status"/],
    ["catalog.json has no network access", { [catalog]: catalogFile({ networkAccess: undefined }) }, catalog, /"networkAccess"/],
    ["catalog.json has no secrets", { [catalog]: catalogFile({ secrets: undefined }) }, catalog, /"secrets"/],
    ["a deprecated plugin has no notice", { [catalog]: catalogFile({ status: "deprecated" }) }, catalog, /deprecation\.notice/],
    ["the support address is not https", { [catalog]: catalogFile({ supportChannel: { label: "x", url: "javascript:alert(1)" } }) }, catalog, /https/],
    ["the last eval has no version", { [catalog]: catalogFile({ lastEval: { date: "2026-01-01" } }) }, catalog, /"lastEval"/],
    ["a skill folder has no SKILL.md", remove(`${KIT}/skills/code-review/SKILL.md`), `${KIT}/skills/code-review/SKILL.md`, /missing/],
    ["a skill has no frontmatter", { [skillFile]: "# React\n" }, skillFile, /no frontmatter/],
    ["a skill has open frontmatter", { [skillFile]: "---\nname: react\n" }, skillFile, /not closed/],
    ["a skill has no name", { [skillFile]: skill("description: x") }, skillFile, /"name"/],
    ["a skill has no description", { [skillFile]: skill("name: react") }, skillFile, /"description"/],
    ["a skill has an open quote", { [skillFile]: skill('name: react\ndescription: "x') }, skillFile, /quote/],
    ["a skill has an unreadable line", { [skillFile]: skill("name: react\n???\ndescription: x") }, skillFile, /line 3/],
    ["a skill name is a path", { [skillFile]: skill("name: ../x\ndescription: x") }, skillFile, /name "\.\.\/x"/],
    ["an agent has no description", { [agentFile]: skill("name: bug-hunter") }, agentFile, /"description"/],
    ["an agent is in a subfolder", { [`${KIT}/agents/team/x.md`]: skill("name: x\ndescription: x") }, `${KIT}/agents/team/x.md`, /subfolders/],
    ["a hooks file is not JSON", { [hooks]: "{" }, hooks, /not valid JSON/],
    ["a hooks file has no hooks", { [hooks]: {} }, hooks, /"hooks"/],
    ["a hook has no command", { [hooks]: { hooks: { Stop: [{ hooks: [{ type: "command" }] }] } } }, hooks, /"command"/],
    ["two skills of a plugin have one name", { [`${KIT}/skills/copy/SKILL.md`]: skill("name: react\ndescription: x") }, skillFile, /same ID/],
    ["two names differ only in letter case", {
      [`${KIT}/skills/one/SKILL.md`]: skill("name: Review\ndescription: x"), [`${KIT}/skills/two/SKILL.md`]: skill("name: review\ndescription: x"),
    }, `${KIT}/skills/two/SKILL.md`, /same ID or data file/],
  ];
  for (const [title, change, file, reason] of cases) it(title, () => stops(repo(change), file, reason));

  const link = (path, target) => (root) => {
    const from = join(root, path);
    if (existsSync(from)) renameSync(from, join(root, target));
    symlinkSync(join(root, target), from);
  };
  it("a plugin folder is a symbolic link inside the repository", () => stops(repo(link(KIT, "elsewhere")), KIT, /symbolic link/));
  it("the folder of all plugins is a symbolic link", () => stops(repo(link("plugins", "elsewhere")), "plugins", /symbolic link/));
  it("a nested file is a symbolic link", () =>
    stops(repo((root) => symlinkSync("../../README.md", join(root, KIT, "skills/react/extra.md"))), `${KIT}/skills/react/extra.md`, /symbolic link/));
  it("a skill folder is a symbolic link", () =>
    stops(repo((root) => symlinkSync("react", join(root, KIT, "skills/linked"))), `${KIT}/skills/linked`, /symbolic link/));
  it("marketplace.json is a symbolic link", () => stops(repo(link(MARKET, "market.json")), MARKET, /symbolic link/));
  it("CODEOWNERS is a symbolic link", () => stops(repo(link("CODEOWNERS", "owners.txt")), "CODEOWNERS", /symbolic link/));

  it("all errors are printed, each on one line", async () => {
    const result = await build(repo((root) => {
      rmSync(join(root, manifest));
      editJson(root, MARKET, (data) => data.plugins.push({ name: "x\n::error::injected", source: "./plugins/x" }));
    }));
    assert.equal(result.code, 1);
    assert.equal(result.lines("ERROR").length, 2, result.stderr);
    assert.ok(!result.stderr.split("\n").some((line) => line.startsWith("::")));
    assert.ok(!existsSync(result.out));
  });
});

describe("git state", { concurrency: true }, () => {
  const tagged = (result) => ["review-kit", "planning-kit"].map((name) => result.entry(`plugin:${name}:${name}`).tagged);

  it("a release tag of the current version decides the mark", async () => {
    const result = await built();
    assert.deepEqual(tagged(result), [true, false]);
    const releases = result.json("releases.json").items.filter((item) => item.plugin === "planning-kit");
    assert.deepEqual(releases.map((item) => [item.version, item.tagged]), [["1.1.0", false], ["1.0.0", true]]);
  });

  it("a repository without tags is fine", async () => {
    const root = repo();
    git(root, "tag", "--delete", ...git(root, "tag").trim().split("\n"));
    const result = await build(root);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(tagged(result), [false, false]);
  });

  it("a shallow clone stops the build", async () => {
    const root = repo({ "README.md": "second commit\n" });
    const clone = join(root, "..", "clone");
    git(root, "clone", "--quiet", "--depth", "1", `file://${root}`, clone);
    await stops(clone, ".git", /shallow/);
  });

  it("a folder without git, or below the top of a repository, stops the build", async () => {
    const root = repo();
    await stops(join(root, KIT), ".git", /top of a git repository/).finally(() => rmSync(join(root, "plugins/out"), { recursive: true }));
    rmSync(join(root, ".git"), { recursive: true });
    await stops(root, ".git", /failed|top of a git repository/);
  });

  it("uncommitted changes are marked as local, and stop the build in CI", async () => {
    const root = repo();
    writeFileSync(join(root, KIT, "README.md"), "# Changed\n");
    const result = await build(root);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.json("index.json").commit.local, true);
    rmSync(result.out, { recursive: true });
    await stops(root, ".git", /uncommitted/, { env: { CI: "true" } });
    const untracked = repo();
    mkdirSync(join(untracked, "notes"));
    writeFileSync(join(untracked, "notes/new.txt"), "x");
    assert.equal((await build(untracked)).json("index.json").commit.local, true);
  });

  it("a clean tree builds in CI, also again after the outputs were written", async () => {
    const root = repo();
    const options = { env: { CI: "true" }, out: join(root, "site/public") };
    for (const run of [1, 2]) assert.equal((await build(root, options)).code, 0, `run ${run}`);
  });

  it("files that git ignores are not in the catalog", async () => {
    const root = repo();
    writeFiles(root, { [`${KIT}/skills/react/node_modules/x.js`]: "x" });
    const result = await build(root);
    assert.equal(result.json("index.json").commit.local, false);
    assert.deepEqual(result.entry("skill:review-kit:react").files, []);
  });
});

describe("optional values", { concurrency: true }, () => {
  it("each missing value gives a warning and null or []", async () => {
    const result = await built();
    const bare = result.entry("plugin:bare-plugin:bare-plugin");
    assert.deepEqual([bare.keywords, bare.owner, bare.supportChannel, bare.lastEval], [[], null, null, null]);
    const { readme, changelog, compatibility } = result.json(bare.body);
    assert.deepEqual([readme, changelog, compatibility], [null, null, null]);
    const warnings = result.lines("WARN").filter((line) => line.includes("bare-plugin")).join("\n");
    for (const part of ["README.md", "CHANGELOG.md", "COMPATIBILITY.md", "keywords", "owner", "supportChannel", "lastEval"]) {
      assert.ok(warnings.includes(part), `${part} not in:\n${warnings}`);
    }
  });

  it("a changelog without the current version gives a warning", async () => {
    const result = await built({ [`${KIT}/CHANGELOG.md`]: "# Changelog\n\n## 1.0.0\n\n- x\n" });
    assert.ok(result.lines("WARN").some((line) => line.includes(`${KIT}/CHANGELOG.md`) && line.includes("1.10.0")));
  });

  it("a version-like heading that is not read gives a warning", async () => {
    const result = await built({ [`${KIT}/CHANGELOG.md`]: "## 1.10.0\n\n### 1.9.0\n\n- x\n\n## 1.8\n\n- y\n\n# v1.7.0\n\n1.6.0\n-----\n" });
    const warnings = result.lines("WARN").filter((line) => line.includes(`${KIT}/CHANGELOG.md`));
    for (const version of ["1.9.0", "1.8", "v1.7.0", "1.6.0"]) {
      assert.ok(warnings.some((line) => line.includes(`"${version}"`)), `${version} not in:\n${warnings.join("\n")}`);
    }
    assert.deepEqual(result.json("releases.json").items.filter((item) => item.plugin === "review-kit").map((item) => item.version), ["1.10.0"]);
  });
});

describe("releases", { concurrency: true }, () => {
  it("are ordered by date, plugin and version, without Unreleased", async () => {
    const { items } = (await built()).json("releases.json");
    assert.deepEqual(items.map((item) => `${item.date} ${item.plugin} ${item.version}`), [
      "2026-03-10 planning-kit 1.1.0", "2026-03-10 review-kit 1.10.0", "2026-03-10 review-kit 1.9.0",
      "2026-02-01 planning-kit 1.0.0", "2026-01-31 review-kit 1.0.0", "null old-notes 0.9.0",
    ]);
    assert.equal(items[1].markdown, "- Second opinion.");
    assert.ok(!items.some((item) => item.markdown.includes("Work in progress")));
  });

  it("are read from every usual heading form, but not from code or comments", async () => {
    const changelog = [
      "## [1.0.0] - 2026-01-31", "- a", "### Added", "- b", "## 1.1.0 (2026-01-31)", "```md", "## 9.9.9 - 2026-01-01", "```",
      "## v1.2.0 — 2026-01-31", "<!--", "## 8.8.8", "-->", "## 1.3.0", "## [1.4.0](https://example.com/2020-01-01) (2026-02-01)",
      "## 2.0.0-rc.10", "## 2.0.0-rc.9", "## 2.0.0", "## 2.1.0 - 2026-02-31",
    ].join("\n\n");
    const result = await built({ [`${KIT}/CHANGELOG.md`]: changelog });
    const items = result.json("releases.json").items.filter((item) => item.plugin === "review-kit");
    assert.deepEqual(items.map((item) => [item.version, item.date]), [
      ["1.4.0", "2026-02-01"], ["1.2.0", "2026-01-31"], ["1.1.0", "2026-01-31"], ["1.0.0", "2026-01-31"],
      ["2.1.0", null], ["2.0.0", null], ["2.0.0-rc.10", null], ["2.0.0-rc.9", null], ["1.3.0", null],
    ]);
    assert.equal(items[3].markdown, "- a\n\n### Added\n\n- b");
    assert.match(items[2].markdown, /## 9\.9\.9/);
    assert.ok(result.lines("WARN").some((line) => line.includes("2026-02-31")));
  });
});

describe("frontmatter", { concurrency: true }, () => {
  const read = async (lines) => {
    const result = await built({ [`${KIT}/agents/bug-hunter.md`]: skill(["name: bug-hunter", ...lines].join("\n")) });
    return result.entry("agent:review-kit:bug-hunter");
  };
  const cases = [
    ["plain text with a colon", ["description: Use after: a change, not before"], "Use after: a change, not before"],
    ["plain text with a comment", ["description: Issue#5 is fixed # a comment"], "Issue#5 is fixed"],
    ["plain text over two lines", ["description: first", "  second"], "first second"],
    ["plain text with an empty line", ["description: first", "  second", "", "  third"], "first second\nthird"],
    ["double quotes", ['description: "a \\"b\\": c # d \\u00e9"'], 'a "b": c # d \u00e9'],
    ["single quotes", ["description: 'it''s: fine'"], "it's: fine"],
    ["folded block", ["description: >-", "  one", "  two", "", "  three"], "one two\nthree"],
    ["literal block", ["description: |", "  one", "    two", "  three"], "one\n  two\nthree"],
    ["nested values of other keys", ["hooks:", "  PreToolUse:", "    - matcher: \"Bash\"", "description: x", "skills:", "- a"], "x"],
  ];
  for (const [title, lines, expected] of cases) {
    it(title, async () => assert.equal((await read(lines)).description, expected));
  }

  it("lists of tools in each form", async () => {
    const forms = [
      ["tools: Read, Bash(a, b), Grep"], ["tools: [Read, \"Bash(a, b)\", Grep]"], ["tools:", "  - Read", "  - Bash(a, b)", "  - 'Grep'"],
      ["tools:", "- Read", "- Bash(a, b)", "- Grep"],
    ];
    const agents = await Promise.all(forms.map((lines) => read(["description: x", ...lines])));
    for (const agent of agents) assert.deepEqual(agent.tools, ["Read", "Bash(a, b)", "Grep"]);
  });
});

it("the index script imports only node: modules", () => {
  const source = readFileSync(SCRIPT, "utf8");
  const imports = [...source.matchAll(/\bfrom\s+"([^"]+)"|\bimport\s*\(?\s*"([^"]+)"/g)].map((match) => match[1] ?? match[2]);
  assert.ok(imports.length > 0);
  assert.deepEqual(imports.filter((name) => !name.startsWith("node:")), []);
  assert.ok(!source.includes("require("));
});

it("reports the size of the index with 500 entries", async (t) => {
  const result = await build(makeSampleRepo(join(base, "big", "repo"), { entries: 500 }));
  assert.equal(result.code, 0, result.stderr);
  const index = readFileSync(join(result.out, "index.json"));
  assert.equal(JSON.parse(index).entries.length, 500);
  t.diagnostic(`index.json with 500 entries: ${(index.length / 1024).toFixed(0)} KB raw, ${(gzipSync(index).length / 1024).toFixed(0)} KB gzipped`);
});
