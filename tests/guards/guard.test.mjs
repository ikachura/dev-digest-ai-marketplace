import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ARCH, SPEC, VERIFY, folder, hookInput, install, run } from "./run-guard.mjs";

const plugins = join(dirname(fileURLToPath(import.meta.url)), "../../plugins");
const project = folder();
const GUARDS = [ARCH, VERIFY, SPEC, { ...SPEC, tool: "Edit" }];
const LABEL = (guard) => (guard.tool === "Bash" ? /^readonly-bash: blocked: \S/ : /^spec-write-guard: blocked: \S/);
const FORBIDDEN = { Bash: { command: "rm -rf x" }, Write: { file_path: "/etc/x", content: "x" }, Edit: { file_path: "/etc/x", old_string: "a", new_string: "b" } };

const inputOf = (guard, more = {}) => ({ ...hookInput({ ...guard, input: FORBIDDEN[guard.tool], cwd: project }), ...more });
const start = (guard, input, more = {}) =>
  run({ ...guard, project, stdin: typeof input === "string" ? input : JSON.stringify(input), ...more });
const passes = (result, note) => assert.deepEqual(result, { code: 0, out: "", err: "" }, note);
const blocks = (guard, result, reason = /./) => {
  assert.equal(result.code, 2, result.err);
  assert.equal(result.out, "");
  assert.match(result.err, LABEL(guard));
  assert.match(result.err, reason);
};
const withoutNode = (guard) => ({
  root: install(guard.plugin, (edit) =>
    edit("guard.sh", (text) => text.replace(/^NODE_CANDIDATES=".*"$/m, 'NODE_CANDIDATES="/missing/a/node:/missing/b/node"'))),
  env: { PATH: "/usr/bin:/bin" },
});

test("both plugins hold the same read-only guard", () => {
  for (const file of ["guard.sh", "readonly-bash.mjs"]) {
    const [a, b] = [ARCH, VERIFY].map(({ plugin }) => readFileSync(join(plugins, plugin, "hooks", file), "utf8"));
    assert.equal(a, b, file);
  }
});

test("everyone except the guarded agent passes without a message (AC-48)", () => {
  for (const guard of GUARDS) {
    blocks(guard, start(guard, inputOf(guard))); // the same call of the guarded agent
    passes(start(guard, inputOf({ ...guard, agent: undefined })), "main session");
    const name = guard.agent.split(":")[1];
    for (const agent of ["general-purpose", name, `other:${name}`, `${guard.agent}-2`, `x${guard.agent}`, "sdd-engineering:implementer-backend"]) {
      passes(start(guard, inputOf({ ...guard, agent })), agent);
    }
  }
});

test("the name of the agent in a command, a file or a nested object does not make a caller", () => {
  for (const guard of GUARDS) {
    const pair = `"agent_type":"${guard.agent}"`;
    const key = guard.tool === "Bash" ? "command" : "content";
    for (const agent of [undefined, "general-purpose"]) {
      for (const text of [guard.agent, pair, `{${pair}}`, `\\${pair}`, `"agent_type" : "${guard.agent}"`]) {
        passes(start(guard, inputOf({ ...guard, agent }, { tool_input: { ...FORBIDDEN[guard.tool], [key]: text } })), text);
      }
      passes(start(guard, inputOf({ ...guard, agent }, { tool_input: { nested: { agent_type: guard.agent } } })), "nested");
    }
  }
});

test("spaces and line breaks in the JSON do not hide the caller", () => {
  for (const guard of GUARDS) {
    blocks(guard, start(guard, JSON.stringify(inputOf(guard), null, 2)));
    blocks(guard, start(guard, JSON.stringify(inputOf(guard)).replace('"agent_type":', '"agent_type" \n : \t')));
  }
});

test("broken input blocks only when it names the guarded agent as the caller (AC-49)", () => {
  for (const guard of GUARDS) {
    const text = JSON.stringify(inputOf(guard));
    const after = text.indexOf(guard.agent) + guard.agent.length + 1;
    blocks(guard, start(guard, text.slice(0, after)), /not valid JSON/);
    blocks(guard, start(guard, text.slice(0, -1)), /not valid JSON/);
    passes(start(guard, text.slice(0, text.indexOf('"agent_type"'))), "cut before agent_type");
    passes(start(guard, ""), "empty");
    passes(start(guard, "not json"), "not json");
    const other = JSON.stringify(inputOf({ ...guard, agent: "general-purpose" }));
    passes(start(guard, other.slice(0, -1)), "broken input of another agent");
  }
});

test("a missing project folder blocks a guarded call only", () => {
  for (const guard of GUARDS) {
    for (const value of [undefined, ""]) {
      const env = { CLAUDE_PROJECT_DIR: value };
      blocks(guard, start(guard, inputOf(guard), { env }), /CLAUDE_PROJECT_DIR is not set/);
      passes(start(guard, inputOf({ ...guard, agent: undefined }), { env }));
    }
    blocks(guard, start(guard, inputOf(guard), { env: { CLAUDE_PROJECT_DIR: "/missing/project" } }), /check itself failed/);
  }
});

test("without Node a guarded call is blocked, others pass", () => {
  for (const guard of GUARDS) {
    const options = withoutNode(guard);
    blocks(guard, start(guard, inputOf(guard), options), /Node\.js 18 or newer was not found/);
    passes(start(guard, inputOf({ ...guard, agent: undefined }), options));
    passes(start(guard, inputOf({ ...guard, agent: "general-purpose" }), options));
  }
});

test("a crash or an unexpected exit code of the check blocks a guarded call only", () => {
  for (const guard of GUARDS) {
    const script = guard.tool === "Bash" ? "readonly-bash.mjs" : "spec-write.mjs";
    for (const crash of ['throw new Error("boom");', "process.exit(1);", "process.exit(0", "process.kill(process.pid);"]) {
      const root = install(guard.plugin, (edit) => edit(script, () => crash));
      const result = start(guard, inputOf(guard), { root });
      // dash, the `sh` of Ubuntu, reports a killed child in a line of its own.
      blocks(guard, { ...result, err: result.err.replace(/^Terminated\n/, "") }, /the check itself failed/);
      passes(start(guard, inputOf({ ...guard, agent: undefined }), { root }));
    }
  }
});

// A Node stand-in that starts the real one and writes down that it was used.
const standIn = (path, name, log) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${name} >> "${log}"\nexec "${process.execPath}" "$@"\n`);
  chmodSync(path, 0o755);
};

test("Node is found outside PATH, the newest nvm version first, and a broken shim is skipped", () => {
  const home = folder("home with space");
  const log = join(home, "log");
  for (const version of ["v9.11.2", "v20.1.0", "v22.3.10", "v22.3.9"]) {
    standIn(join(home, ".nvm/versions/node", version, "bin/node"), version, log);
  }
  const bin = folder("bin");
  writeFileSync(join(bin, "node"), "#!/bin/sh\necho shim >&2\nexit 127\n");
  chmodSync(join(bin, "node"), 0o755);
  const input = inputOf(ARCH, { tool_input: { command: "git status" } });
  passes(start(ARCH, input, { env: { HOME: home, PATH: `${bin}:/usr/bin:/bin` } }));
  assert.deepEqual([...new Set(readFileSync(log, "utf8").trim().split("\n"))], ["v22.3.10"]);
});

test("Node does not start for other callers", () => {
  const home = folder("home");
  const log = join(home, "log");
  standIn(join(home, "bin/node"), "used", log);
  const env = { HOME: home, PATH: `${join(home, "bin")}:/usr/bin:/bin` };
  passes(start(ARCH, inputOf({ ...ARCH, agent: undefined }), { env }));
  assert.equal(existsSync(log), false);
  blocks(ARCH, start(ARCH, inputOf(ARCH), { env }));
  assert.equal(existsSync(log), true);
});

test("the unchanged wrapper finds Node through a fallback path of this machine", (t) => {
  const places = ["/opt/homebrew/bin/node", "/usr/local/bin/node", `${process.env.HOME}/.volta/bin/node`];
  const nvm = `${process.env.HOME}/.nvm/versions/node`;
  if (!existsSync(nvm) && !places.some((path) => existsSync(path))) return t.skip("no Node in a fallback path");
  passes(start(ARCH, inputOf(ARCH, { tool_input: { command: "git status" } }), { env: { PATH: "/usr/bin:/bin" } }));
});

test("NODE_OPTIONS of the user's shell does not disturb the check", () => {
  passes(start(ARCH, inputOf(ARCH, { tool_input: { command: "git status" } }), { env: { NODE_OPTIONS: "--import=/missing.mjs" } }));
});
