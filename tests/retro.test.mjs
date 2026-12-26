// workflow-retro/scripts/collect.mjs on an invented transcript, started from another folder, as in an installed plugin.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../plugins/sdd-engineering/", import.meta.url));
const session = "11111111-2222-3333-4444-555555555555";
let temp, project, plugin, config, out;

const row = (minute, model, output, text, id) => ({
  type: "assistant",
  timestamp: new Date(Date.UTC(2026, 11, 26, 10, minute)).toISOString(),
  message: {
    id, model, role: "assistant", content: [{ type: "text", text }],
    usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: output },
  },
});
const write = (path, rows) => writeFileSync(path, rows.map((r) => JSON.stringify(r)).join("\n"));
const section = (title) => out.split(`\n## ${title}\n`)[1].split("\n## ")[0];

before(() => {
  temp = mkdtempSync(join(tmpdir(), "retro test ")); // the space is on purpose
  plugin = join(temp, "cache", "sdd-engineering", "1.0.0");
  cpSync(source, plugin, { recursive: true });
  project = join(temp, "project");
  mkdirSync(join(project, ".claude", "agents"), { recursive: true });
  writeFileSync(join(project, ".claude", "agents", "local-helper.md"), "---\nname: local-helper\nmodel: haiku\n---\nHelp.\n");

  config = join(temp, "config");
  const dir = join(config, "projects", "invented");
  const agents = join(dir, session, "subagents");
  mkdirSync(agents, { recursive: true });
  write(join(dir, `${session}.jsonl`), [row(0, "claude-sonnet-5-6", 1000, "Done.", "m0")]);
  // 100,000 output tokens: $1.00 on Sonnet 5.6, $2.00 on Opus 5.6.
  const add = (id, agentType, minute, model, text) => {
    writeFileSync(join(agents, `agent-${id}.meta.json`), JSON.stringify({ agentType, description: `task ${id}`, toolUseId: id }));
    write(join(agents, `agent-${id}.jsonl`), [row(minute, model, 100_000, text, `m-${id}`)]);
  };
  add("a1", "sdd-engineering:spec-creator", 1, "claude-sonnet-5-6", "**Status:** `DONE` — saved");
  add("a2", "architecture-review:architecture-reviewer", 2, "claude-sonnet-5-6", "### Verdict\n`NO RULES`");
  add("a3", "sdd-engineering:plan-verifier", 3, "claude-opus-5-6", "### Verdict\n`PASS`");
  add("a4", "local-helper", 4, "claude-sonnet-5-6", "ok");

  out = execFileSync(
    process.execPath,
    [join(plugin, "skills/workflow-retro/scripts/collect.mjs"), session, "--history", "retros", "--out", "retros/2026-12-26-x.json"],
    { cwd: project, encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: config }, stdio: ["ignore", "pipe", "pipe"] },
  );
});
after(() => rmSync(temp, { recursive: true, force: true }));

test("plugin agents stand under their full names with their cost", () => {
  const table = section("By agent type");
  assert.match(table, /^\| sdd-engineering:spec-creator \| 1 \| \$1\.00 \|/m);
  assert.match(table, /^\| architecture-review:architecture-reviewer \| 1 \| \$1\.00 \|/m);
  assert.match(table, /^\| sdd-engineering:plan-verifier \| 1 \| \$2\.00 \|/m);
});

test("the definition comes from the plugin or from the project's own agents", () => {
  assert.match(out, /^\| sdd-engineering:plan-verifier \|.*\| sonnet \/ medium \| sdd-engineering \d+\.\d+\.\d+ \| opus-5-6/m);
  assert.match(out, /^\| local-helper \|.*\| haiku \/ — \| current file \| sonnet-5-6/m);
  assert.match(out, /^Definition not available: architecture-review:architecture-reviewer$/m);
});

test("the status of each agent is read from its report", () => {
  const table = section("Runs in start order");
  assert.match(table, /sdd-engineering:spec-creator .*\| DONE \|$/m);
  assert.match(table, /architecture-review:architecture-reviewer .*\| NO RULES \|$/m);
});

test("it writes into the project and never into the plugin", () => {
  const record = JSON.parse(readFileSync(join(project, "retros/2026-12-26-x.json"), "utf8"));
  assert.deepEqual(record.runs.slice(1).map((r) => r.type)[0], "sdd-engineering:spec-creator");
  assert.equal(existsSync(join(plugin, "retros")), false);
});
