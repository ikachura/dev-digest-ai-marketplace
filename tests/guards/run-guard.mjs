// Starts a guard exactly as Claude Code does: the command string of hooks.json through `sh -c`.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugins = join(dirname(fileURLToPath(import.meta.url)), "../../plugins");

export const ARCH = { plugin: "architecture-review", agent: "architecture-review:architecture-reviewer", tool: "Bash" };
export const VERIFY = { plugin: "sdd-engineering", agent: "sdd-engineering:plan-verifier", tool: "Bash" };
export const SPEC = { plugin: "sdd-engineering", agent: "sdd-engineering:spec-creator", tool: "Write" };

const temp = realpathSync(mkdtempSync(join(tmpdir(), "guard tests ")));
process.on("exit", () => rmSync(temp, { recursive: true, force: true }));
let count = 0;

/** A new empty folder; its path contains spaces. */
export function folder(name = "a project") {
  const path = join(temp, String(++count), name);
  mkdirSync(path, { recursive: true });
  return path;
}

/** A copy of the plugin's hooks in a folder with a space; `change` may edit the copied files. */
export function install(plugin, change = () => {}) {
  const root = folder("plugin root");
  cpSync(join(plugins, plugin, "hooks"), join(root, "hooks"), { recursive: true });
  change((file, edit) => {
    const path = join(root, "hooks", file);
    const old = readFileSync(path, "utf8");
    const text = edit(old);
    if (text === old) throw new Error(`the edit of ${file} changed nothing`);
    writeFileSync(path, text);
  });
  return root;
}
const installed = { [ARCH.plugin]: install(ARCH.plugin), [VERIFY.plugin]: install(VERIFY.plugin) };

export function hookCommand(plugin, tool) {
  const { hooks } = JSON.parse(readFileSync(join(plugins, plugin, "hooks/hooks.json"), "utf8"));
  const found = hooks.PreToolUse.filter((entry) => new RegExp(`^(${entry.matcher})$`).test(tool));
  if (found.length !== 1 || found[0].hooks.length !== 1) throw new Error(`one ${tool} hook expected in ${plugin}`);
  return found[0].hooks[0].command;
}

/** The input Claude Code sends: agent_type stands before tool_input. */
export const hookInput = ({ agent, tool, input, cwd }) => ({
  session_id: "s1",
  cwd,
  ...(agent ? { agent_id: "a1", agent_type: agent } : {}),
  hook_event_name: "PreToolUse",
  tool_name: tool,
  tool_input: input,
});

const prepare = ({ plugin, tool, project, root = installed[plugin], env = {} }) => {
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, CLAUDE_PLUGIN_ROOT: root, CLAUDE_PROJECT_DIR: project };
  const merged = Object.fromEntries(Object.entries({ ...base, ...env }).filter(([, value]) => value !== undefined));
  return { args: ["-c", hookCommand(plugin, tool)], env: merged };
};

export function run(options) {
  const { args, env } = prepare(options);
  const result = spawnSync("/bin/sh", args, { input: options.stdin, env, encoding: "utf8" });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

/** The same without waiting, at most 8 at a time: the command lists are long. */
let free = 8;
const waiting = [];
export async function runAsync(options) {
  if (free === 0) await new Promise((go) => waiting.push(go));
  else free -= 1;
  try {
    const { args, env } = prepare(options);
    return await new Promise((done, fail) => {
      const child = spawn("/bin/sh", args, { env });
      const result = { code: null, out: "", err: "" };
      child.stdout.setEncoding("utf8").on("data", (text) => (result.out += text));
      child.stderr.setEncoding("utf8").on("data", (text) => (result.err += text));
      child.on("error", fail).on("close", (code) => done({ ...result, code }));
      child.stdin.on("error", () => {}).end(options.stdin);
    });
  } finally {
    if (waiting.length > 0) waiting.shift()();
    else free += 1;
  }
}
