// Starts Claude Code for the evals. This is the only file that starts a model.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { closeSync, cpSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { contentHash, isPluginContent, listFiles } from '../../lib/plugins.mjs';
import { gradeChecks } from './checks.mjs';
import { parseRun } from './stream.mjs';
import { UsageError, copyTree, exists, readTree, round, writeJson } from './util.mjs';

export const SONNET = 'claude-sonnet-5-6';
const BASE_TOOLS = ['Skill', 'Agent', 'SendMessage'];
const DENIED_TOOLS = ['Bash(git push *)', 'Bash(git push)', 'Bash(gh *)'];
const TURN_TIMEOUT_MS = 60 * 60 * 1000;

/** Settings of the session that starts the runner must not reach the runs. Only the login may. */
const LOGIN = ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'];
const SESSION_SETTING = /^(?:CLAUDE|ANTHROPIC_|OTEL_|DISABLE_|ENABLE_|MAX_|BASH_|GIT_)/;

export function runEnv({ subagentModel = null, extra = {} } = {}, source = process.env) {
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => LOGIN.includes(key) || !SESSION_SETTING.test(key)));
  return {
    ...env,
    CLAUDE_CODE_SHELL: '/bin/bash',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '1800000',
    ANTHROPIC_DEFAULT_SONNET_MODEL: SONNET,
    PATH: `${dirname(process.execPath)}${delimiter}${source.PATH ?? ''}`,
    ...(subagentModel && { CLAUDE_CODE_SUBAGENT_MODEL: subagentModel, CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1' }),
    ...extra,
  };
}

/** Command line of one turn. `capUsd` is what is left of the limit of the run. */
export function turnArgs({ prompt, model, effort, pluginDirs = [], sessionId = null, allowedTools = [], capUsd, output = 'stream' }) {
  return [
    '-p', prompt,
    '--model', model,
    ...(effort ? ['--effort', effort] : []),
    ...pluginDirs.flatMap((dir) => ['--plugin-dir', dir]),
    ...(sessionId ? ['--resume', sessionId] : []),
    '--setting-sources', 'project', '--strict-mcp-config',
    '--permission-mode', 'acceptEdits', '--permission-prompts', 'none',
    '--allowedTools', ...BASE_TOOLS, ...allowedTools,
    '--disallowedTools', ...DENIED_TOOLS,
    ...(output === 'stream' ? ['--output-format', 'stream-json', '--verbose', '--forward-subagent-text', '--include-hook-events'] : []),
    '--max-budget-usd', String(capUsd),
  ];
}

/** The path of `claude`, looked up before the runner changes PATH. */
export function findClaude() {
  const found = spawnSync('/bin/sh', ['-c', 'command -v claude'], { encoding: 'utf8' }).stdout.trim();
  if (!found.startsWith('/')) throw new UsageError('claude was not found on PATH');
  return found;
}

/** The version is part of the experiment, so another one stops the batch before it spends anything. */
export function checkVersion(claude, expected) {
  const line = execFileSync(claude, ['--version'], { encoding: 'utf8', env: runEnv() }).split('\n')[0].trim();
  if (line !== `${expected} (Claude Code)`) throw new UsageError(`Claude Code ${expected} is required, but \`claude --version\` says: ${line}`);
}

const running = new Set();
let stopping = false;
/** Ends all model processes. Their runs count as interrupted, and their reservations stay open. */
export function stopAll() {
  stopping = true;
  for (const kill of running) kill();
}
export const isStopping = () => stopping;

/** Runs one process to its end. `stdout` is a file, or null to get it as text. */
export function start(claude, args, { cwd, env, stdout = null, stderr = null, input = '', timeoutMs = TURN_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    const handles = [stdout, stderr].map((file) => (file ? openSync(file, 'w') : null));
    const started = Date.now();
    const child = spawn(claude, args, { cwd, env: { ...env, PWD: cwd }, detached: true, stdio: ['pipe', handles[0] ?? 'pipe', handles[1] ?? 'ignore'] });
    let text = '';
    let timedOut = false;
    child.stdout?.setEncoding('utf8').on('data', (chunk) => (text += chunk));
    child.stdin.on('error', () => {}); // The process may end without reading its input.
    child.stdin.end(input);
    const kill = () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // It has ended.
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, timeoutMs);
    running.add(kill);
    const done = () => {
      clearTimeout(timer);
      running.delete(kill);
      handles.forEach((handle) => handle !== null && closeSync(handle));
    };
    child.on('error', (error) => {
      done();
      reject(error);
    });
    child.on('close', (exitCode) => {
      done();
      resolve({ exitCode, timedOut, durationMs: Date.now() - started, text });
    });
  });
}

/** A new project: the fixture, the files of the case on top, one commit. */
export function makeWorkspace(fixture, overlay) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'project-')));
  copyTree(fixture, dir);
  if (exists(overlay)) copyTree(overlay, dir);
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Demo User');
  git('config', 'user.email', 'demo@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('add', '-A');
  git('commit', '-q', '-m', 'Initial commit');
  return dir;
}

/**
 * Copies the plugins to a temporary folder. So a file that changes during a batch does not reach a run, and no agent can
 * read the eval cases, because only plugin content is copied.
 */
export function copyPlugins(names, root, facts) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'plugins-')));
  for (const name of names) {
    const from = join(root, 'plugins', name);
    for (const path of listFiles(from).filter(isPluginContent)) {
      mkdirSync(dirname(join(base, name, path)), { recursive: true });
      cpSync(join(from, path), join(base, name, path), { verbatimSymlinks: true });
    }
    if (contentHash(join(base, name)) !== facts[name].contentHash) throw new UsageError(`plugins/${name} changed while it was copied`);
  }
  return { dirs: Object.fromEntries(names.map((name) => [name, join(base, name)])), remove: () => rmSync(base, { recursive: true, force: true }) };
}

/** Why the session was not the one that was asked for, or null. Such a run proves nothing, so the batch stops. */
export function setupProblem(init, { version, model, plugins, installed }) {
  if (!init) return null;
  if (init.version !== version) return `Claude Code ${init.version} ran, not ${version}`;
  if (init.model?.replace(/\[.*\]$/, '') !== model) return `model ${init.model} ran, not ${model}`;
  const loaded = Object.fromEntries(init.plugins.map((plugin) => [plugin.name, plugin.version]));
  for (const [name, fact] of Object.entries(plugins)) {
    if (!(name in loaded)) return `plugin ${name} was not loaded`;
    if (fact.version && loaded[name] !== fact.version) return `plugin ${name} ${loaded[name]} was loaded, not ${fact.version}`;
  }
  const extra = Object.keys(loaded).filter((name) => !(name in plugins));
  return extra.length && !installed ? `other plugins were loaded: ${extra.join(', ')}` : null;
}

const turnFile = (runDir, number, kind) => join(runDir, `turn-${number}.${kind}`);
const treeDir = (runDir, number) => join(runDir, 'files', `turn-${number}`);

/** Runs one turn, stores its stream and the state of the project after it, and returns the parsed run so far. */
export async function runTurn({ claude, runDir, cwd, number, prompt, capUsd, sessionId, ...options }) {
  if (number === 1) copyTree(cwd, treeDir(runDir, 0));
  const { exitCode, timedOut, durationMs } = await start(
    claude,
    turnArgs({ ...options, prompt, capUsd, sessionId }),
    { cwd, env: runEnv(options), stdout: turnFile(runDir, number, 'jsonl'), stderr: turnFile(runDir, number, 'err') },
  );
  copyTree(cwd, treeDir(runDir, number));
  const metaFile = join(runDir, 'meta.json');
  const meta = exists(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : { turns: [] };
  meta.turns.push({ prompt, capUsd, exitCode, timedOut, durationMs });
  meta.stopped = isStopping();
  writeJson(metaFile, meta);
  return loadRun(runDir);
}

/** Reads a stored run. */
export function loadRun(runDir) {
  const meta = JSON.parse(readFileSync(join(runDir, 'meta.json'), 'utf8'));
  const run = parseRun(
    meta.turns.map(({ prompt }, i) => ({
      prompt,
      text: readFileSync(turnFile(runDir, i + 1, 'jsonl'), 'utf8'),
      stderr: readFileSync(turnFile(runDir, i + 1, 'err'), 'utf8'),
    })),
  );
  return { ...run, meta, durationMs: meta.turns.reduce((total, turn) => total + turn.durationMs, 0) };
}

/** Runs all turns of a case. The cap of each turn is the rest of the limit, because --resume starts a new cap. */
export async function runSession({ claude, runDir, cwd, item, pluginDirs, limitUsd, expected }) {
  mkdirSync(dirname(runDir), { recursive: true });
  mkdirSync(runDir); // Fails if it exists: a stored run is never overwritten.
  let run = null;
  for (const [i, turn] of item.turns.entries()) {
    const capUsd = round(limitUsd - (run?.costUsd ?? 0));
    if (isStopping() || capUsd < 0.001) break;
    run = await runTurn({
      claude, runDir, cwd, number: i + 1, prompt: turn.prompt, capUsd, sessionId: run?.sessionId, pluginDirs,
      model: item.model, effort: item.effort, subagentModel: item.subagentModel, allowedTools: [...item.allowedTools, ...turn.allowedTools],
    });
    run.setup = setupProblem(run.turns.at(-1).init, expected);
    if (run.setup || run.costUsd === null || !run.turns.at(-1).finished) break;
  }
  if (run && isStopping()) writeJson(join(runDir, 'meta.json'), { ...run.meta, stopped: true });
  return run; // null when the runner was stopped before the first turn
}

/** Runs the command of a check: on a copy of the project, or in the project itself when it is an installed one. */
export function commandRunner(cwd = null) {
  return ({ run, heldOut, timeoutSec = 120 }, treePath, caseDir) => {
    const dir = cwd ?? realpathSync(mkdtempSync(join(tmpdir(), 'check-')));
    if (cwd && heldOut) throw new UsageError('a held-out file needs a copy of the project');
    try {
      if (!cwd) copyTree(treePath, dir);
      if (heldOut) {
        mkdirSync(dirname(join(dir, heldOut.to)), { recursive: true });
        writeFileSync(join(dir, heldOut.to), readFileSync(join(caseDir, heldOut.from)));
      }
      // The code under test was written by a model: it gets no keys and no home folder.
      const env = { PATH: runEnv().PATH, HOME: dir, TMPDIR: tmpdir(), CI: '1', NO_COLOR: '1' };
      const result = spawnSync('/bin/sh', ['-c', run], { cwd: dir, env, encoding: 'utf8', timeout: timeoutSec * 1000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
      return { exitCode: result.status, timedOut: result.error?.code === 'ETIMEDOUT', output: `${result.stdout}\n${result.stderr}` };
    } finally {
      if (!cwd) rmSync(dir, { recursive: true, force: true });
    }
  };
}

/**
 * Verdict of a stored run: `pass`, `fail`, or `excluded` when it ended because of a network, service or limit failure
 * (AC-61) or because the runner was stopped. Its own spending limit is a `fail`.
 */
export function gradeRun(runDir, item, { runCommand = commandRunner() } = {}) {
  const run = loadRun(runDir);
  const trees = Array.from({ length: run.turns.length + 1 }, (_, i) => readTree(treeDir(runDir, i)));
  const last = run.turns.at(-1);
  const complete = last.finished && run.turns.length === item.turns.length;
  const excludedReason = run.meta.stopped && !complete ? 'the runner was stopped' : last.serviceFailure;
  const checks = gradeChecks(item.checks, { run, trees, caseDir: item.dir, runCommand }, item.turns.length);
  const verdict = excludedReason ? 'excluded' : checks.every((check) => check.passed) ? 'pass' : 'fail';
  return { run, trees, result: { verdict, costUsd: run.costUsd === null ? null : round(run.costUsd), durationMs: run.durationMs, excludedReason, checks } };
}
