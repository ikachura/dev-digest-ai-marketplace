// Runs with the plugins that are installed in another project: smoke eval, full workflow, which plugins a session loads.
import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { contentHash, readJson } from '../../lib/plugins.mjs';
import { loadedPlugins } from './cases.mjs';
import { checkVersion, runEnv, runSession, runTurn, setupProblem, start, turnArgs } from './claude.mjs';
import { commandRunner, gradeRun, loadRun } from './grade.mjs';
import { readGroup, readScenario, saveGroup } from './cost.mjs';
import { readConfig, settle } from './records.mjs';
import { parseRun, replacedTurns } from './stream.mjs';
import { readTree } from './tree.mjs';
import { UsageError, cleanCommit, exists, publishJson, round, today, writeJson } from './util.mjs';

function projectFolder(path) {
  if (!path) throw new UsageError('--installed <project> is required');
  const dir = resolve(path);
  if (!existsSync(join(dir, '.claude/settings.json'))) throw new UsageError(`${dir} has no .claude/settings.json, so no plugin is installed there for the project`);
  return realpathSync(dir);
}

const checkLabel = (label) => {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(label ?? '')) throw new UsageError('--label is required: a-z, 0-9, dots and hyphens');
};
const stamp = (now) => now.toISOString().replace(/\D/g, '').slice(0, 14);
/** Versions are not fixed here: what the session really loaded goes into the result. */
const expectedPlugins = (item, root) => Object.fromEntries(loadedPlugins(item.uses, root).map((name) => [name, {}]));
const installedFacts = (run, names) =>
  Object.fromEntries(
    (run.turns.find((turn) => turn.init)?.init.plugins ?? [])
      .filter((plugin) => names.includes(plugin.name))
      .map((plugin) => [plugin.name, { version: plugin.version, contentHash: existsSync(plugin.path) ? contentHash(plugin.path) : null }]),
  );

export async function smoke(root, { installed, label, claude, ledger, log }) {
  checkLabel(label);
  const project = projectFolder(installed);
  const file = join(root, 'docs/evals/smoke', `${label}.json`);
  if (existsSync(file)) throw new UsageError(`docs/evals/smoke/${label}.json exists already: use another label`);
  const item = readScenario(root, 'smoke');
  const { claudeCodeVersion } = readConfig(root);
  const commit = cleanCommit(root);
  checkVersion(claude, claudeCodeVersion);
  const plugins = expectedPlugins(item, root);
  const now = new Date();
  const runDir = join(root, '.eval-runs', `smoke-${label}-${stamp(now)}`);
  const spendId = ledger.reserve(`smoke ${label}`, item.limitUsd);
  const run = await runSession({
    claude, runDir, cwd: project, item, pluginDirs: [], limitUsd: item.limitUsd,
    expected: { version: claudeCodeVersion, model: item.model, plugins, installed: true },
  });
  settle(ledger, spendId, run, log);
  ledger.publish();
  if (!run) return 1;
  if (run.setup) throw new UsageError(run.setup);
  const { result, trees } = gradeRun(runDir, item, { runCommand: commandRunner(project) });
  publishJson(file, {
    schemaVersion: 1, id: item.id, label, date: today(now), startedAt: now.toISOString(), commit, claudeCodeVersion,
    model: item.model, effort: item.effort, models: Object.keys(run.tokens), plugins: installedFacts(run, Object.keys(plugins)), ...result,
  });
  log(`smoke ${label}: ${result.verdict}, $${result.costUsd ?? 'unknown'}${result.excludedReason ? `, ${result.excludedReason}` : ''}`);
  for (const check of result.checks.filter((entry) => !entry.passed)) log(`  ${check.id}: ${check.detail}`);
  const made = [...trees.at(-1).files.keys()].filter((path) => !trees[0].files.has(path));
  if (made.length) log(`new files in the project, remove them: ${made.join(', ')}`);
  return result.verdict === 'pass' ? 0 : 1;
}

/**
 * The full workflow, one turn per call, because a person reads the spec and the plan before an approval is sent.
 * Without options the next prepared turn is sent. `promptFile` sends another message instead. `finish` grades and closes.
 */
export async function full(root, { installed, limitUsd, promptFile, finish, claude, ledger, log }) {
  const item = readScenario(root, 'full');
  const { claudeCodeVersion } = readConfig(root);
  const stateFile = join(root, '.eval-runs/full.json');
  const plugins = expectedPlugins(item, root);
  let state = existsSync(stateFile) ? readJson(stateFile) : null;
  if (finish) {
    if (!state) throw new UsageError('no full workflow is open');
    return finishFull(root, { state, stateFile, item, plugins, claudeCodeVersion, ledger, log });
  }
  checkVersion(claude, claudeCodeVersion);
  if (!state) {
    if (readGroup(root, 'full')) throw new UsageError('docs/evals/cost/full.json exists already. Rename it to keep the old result');
    const project = projectFolder(installed);
    const now = new Date();
    const limit = limitUsd ?? item.limitUsd;
    const commit = cleanCommit(root);
    state = { project, limitUsd: limit, commit, startedAt: now.toISOString(), date: today(now), dir: `full-${stamp(now)}`, scripted: [], spendId: ledger.reserve('scenario full', limit) };
    writeJson(stateFile, state);
  } else if (installed && projectFolder(installed) !== state.project) throw new UsageError(`the open workflow runs in ${state.project}`);

  const runDir = join(root, '.eval-runs', state.dir);
  const before = exists(join(runDir, 'meta.json')) ? loadRun(runDir) : null;
  if (before && before.costUsd === null) throw new UsageError('the cost so far is unknown, so no turn can follow. Close it with --finish');
  const capUsd = round(state.limitUsd - (before?.costUsd ?? 0));
  if (capUsd < 0.01) throw new UsageError(`the limit of $${state.limitUsd} is used up. Close it with --finish`);
  const next = item.turns[state.scripted.length];
  if (!promptFile && !next) throw new UsageError('all prepared turns were sent. Close the workflow with --finish');
  const number = (before?.turns.length ?? 0) + 1;
  let prompt = promptFile ? readFileSync(promptFile, 'utf8').trim() : next.prompt;
  if (prompt.includes('{plan}')) prompt = prompt.replaceAll('{plan}', newPlan(runDir, number - 1));
  // An extra message belongs to the prepared turn before it and has the same rights.
  const turn = promptFile ? item.turns[Math.max(0, state.scripted.length - 1)] : next;
  const run = await runTurn({
    claude, runDir, cwd: state.project, number, prompt, capUsd, sessionId: before?.sessionId, pluginDirs: [],
    model: item.model, effort: item.effort, subagentModel: item.subagentModel, allowedTools: [...item.allowedTools, ...turn.allowedTools],
  });
  const last = run.turns.at(-1);
  const setup = setupProblem(last.init, { version: claudeCodeVersion, model: item.model, plugins, installed: true });
  if (!promptFile && last.finished) state.scripted.push(number);
  writeJson(stateFile, state);
  log(`turn ${number}: ${last.finished ? 'finished' : `failed${last.serviceFailure ? `, ${last.serviceFailure}` : ''}`}; $${run.costUsd ?? 'unknown'} of $${state.limitUsd} so far; ${state.scripted.length} of ${item.turns.length} prepared turns sent`);
  log(last.reply);
  if (setup) throw new UsageError(`${setup}. Close the workflow with --finish`);
  return last.finished ? 0 : 1;
}

function newPlan(runDir, turn) {
  const before = readTree(join(runDir, 'files/turn-0')).files;
  const found = [...readTree(join(runDir, `files/turn-${turn}`)).files.keys()].filter((path) => path.endsWith('.plan.md') && !before.has(path));
  if (found.length !== 1) throw new UsageError(`expected one new plan, found ${found.length}`);
  return found[0];
}

function finishFull(root, { state, stateFile, item, plugins, claudeCodeVersion, ledger, log }) {
  const runDir = join(root, '.eval-runs', state.dir);
  if (!exists(join(runDir, 'meta.json'))) throw new UsageError(`no turn was stored. Settle the reservation: spend --settle ${state.spendId} --cost <usd>, then delete ${stateFile}`);
  const turnCount = loadRun(runDir).turns.length;
  // Extra messages move the numbers of the prepared turns.
  const checks = item.checks.map((check) => ({ ...check, afterTurn: check.afterTurn ? (state.scripted[check.afterTurn - 1] ?? turnCount + 1) : turnCount }));
  const { run, result } = gradeRun(runDir, { ...item, checks, turns: Array.from({ length: turnCount }) }, { runCommand: commandRunner(state.project) });
  const sent = state.scripted.length;
  result.checks.push({ id: 'all-turns-sent', passed: sent === item.turns.length, detail: `${sent} of ${item.turns.length} prepared turns` });
  if (result.verdict === 'pass' && sent < item.turns.length) result.verdict = 'fail';
  const entry = ledger.entries().find((one) => one.id === state.spendId);
  if (entry.costUsd === null) settle(ledger, state.spendId, run, log);
  else result.costUsd ??= entry.costUsd;
  if (result.costUsd === null) return 1;
  const leftOut = replacedTurns(run).length;
  saveGroup(root, {
    schemaVersion: 1, group: 'full', date: state.date, startedAt: state.startedAt, commit: state.commit, claudeCodeVersion,
    model: item.model, effort: item.effort, limitUsd: state.limitUsd, plugins: installedFacts(run, Object.keys(plugins)),
    turns: turnCount, leftOutTurns: leftOut, extraTurns: turnCount - sent - leftOut, apiCalls: run.apiCalls, toolCalls: run.toolCalls, tokens: run.tokens, ...result,
  });
  ledger.publish();
  rmSync(stateFile);
  log(`full workflow: ${result.verdict}, $${result.costUsd}`);
  for (const check of result.checks.filter((one) => !one.passed)) log(`  ${check.id}: ${check.detail}`);
  return result.verdict === 'pass' ? 0 : 1;
}

// ---------------------------------------------------------------- session

const SESSION = { model: 'claude-haiku-5-5', limitUsd: 0.1, prompt: 'Answer with the one word done.' };

/** Evidence for AC-73: which plugin versions a new session loads, from the first event of its trace. Nothing else is stored. */
export async function session(root, { installed, label, claude, ledger, log }) {
  checkLabel(label);
  const project = projectFolder(installed);
  const file = join(root, 'docs/evals/sessions', `${label}.json`);
  if (existsSync(file)) throw new UsageError(`docs/evals/sessions/${label}.json exists already: use another label`);
  const { claudeCodeVersion } = readConfig(root);
  checkVersion(claude, claudeCodeVersion);
  const { limitUsd, ...options } = SESSION;
  const spendId = ledger.reserve(`session ${label}`, limitUsd);
  const { text, exitCode } = await start(claude, turnArgs({ ...options, capUsd: limitUsd }), { cwd: project, env: runEnv(), timeoutMs: 5 * 60 * 1000 });
  const run = parseRun([{ text }]);
  // Without a known total the full limit is taken.
  ledger.settle(spendId, exitCode === 0 && run.costUsd !== null ? run.costUsd : limitUsd);
  ledger.publish();
  const init = run.turns[0].init;
  const plugins = (init?.plugins ?? []).map(({ name, version, source }) => ({ name, version: version ?? null, marketplace: source?.split('@')[1] ?? null }));
  if (exitCode !== 0 || !plugins.some((plugin) => plugin.name === 'sdd-engineering' && plugin.version)) {
    log(`no evidence: exit code ${exitCode}, plugins loaded besides the built-in ones: ${plugins.map((plugin) => plugin.name).join(', ') || 'none'}`);
    return 1;
  }
  publishJson(file, { schemaVersion: 1, label, date: today(), source: 'event system/init of the session trace', claudeCodeVersion: init.version, plugins });
  for (const plugin of plugins) log(`${plugin.name} ${plugin.version} from ${plugin.marketplace}`);
  return 0;
}
