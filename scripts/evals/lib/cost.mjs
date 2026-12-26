// The cost experiment: 5 runs of one fixed scenario before and 5 after one optimization (AC-57 to AC-63).
import { existsSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, readJson } from '../../lib/plugins.mjs';
import { EVALS, experimentHashes, loadedPlugins, pluginFacts, readCase } from './cases.mjs';
import { checkVersion, copyPlugins, isStopping, makeWorkspace, runEnv, runSession, start } from './claude.mjs';
import { gradeRun, loadRun } from './grade.mjs';
import { readConfig, settle } from './records.mjs';
import { serviceFailure } from './stream.mjs';
import { readTree } from './tree.mjs';
import { BudgetError, UsageError, cleanCommit, publishJson, round, sum, writeJson, writeText } from './util.mjs';

export const GROUPS = ['pilot', 'baseline', 'optimized'];
const RESULTS = [/^docs\/evals\//, /^docs\/COST-BASELINE\.md$/];
const OPTIMIZATION = [...RESULTS, /^plugins\/sdd-engineering\/(?:agents|skills)\//];
const groupFile = (root, group) => join(root, 'docs/evals/cost', `${group}.json`);
export const readGroup = (root, group) => (existsSync(groupFile(root, group)) ? readJson(groupFile(root, group)) : null);
export const saveGroup = (root, state) => publishJson(groupFile(root, state.group), state);
const isCounted = (run) => run.verdict === 'pass' || run.verdict === 'fail';

/** A scenario has the form of a case; what it leaves out comes from `defaults`. */
export function readScenario(root, name, defaults = {}) {
  const dir = join(root, EVALS, 'scenario');
  const item = readCase(join(dir, `${name}.json`), {
    dir: join(dir, name),
    optional: ['note', 'subagentModel', 'allowedTools', 'since', 'fixture', 'model', 'effort', 'limitUsd'],
  });
  return { ...item, ...defaults };
}

const changedSince = (root, commit) => git(root, ['diff', '--name-only', '--no-renames', '-z', commit, 'HEAD']).split('\0').filter(Boolean);

function requireOnlyChanged(root, commit, allowed, what) {
  const outside = changedSince(root, commit).filter((path) => !allowed.some((pattern) => pattern.test(path)));
  if (outside.length) throw new UsageError(`${what} may not start: these files changed since ${commit.slice(0, 7)}: ${outside.slice(0, 8).join(', ')}`);
}

function requireSame(before, now, what) {
  const changed = Object.keys({ ...before, ...now }).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(now[key]));
  if (changed.length) throw new UsageError(`${what}: changed since the group was started: ${changed.join(', ')}`);
}

/** Takes costs that were settled by hand into the group. An open one stops the group. */
function closeOpenRuns(state, ledger) {
  const entries = new Map(ledger.entries().map((entry) => [entry.id, entry]));
  for (const run of state.runs.filter((item) => item.costUsd === null)) {
    const costUsd = entries.get(run.spendId)?.costUsd ?? null;
    if (costUsd === null) throw new UsageError(`the cost of run ${run.number} of ${state.group} is unknown. Look it up, then: spend --settle ${run.spendId} --cost <usd>`);
    run.costUsd = costUsd;
    if (run.verdict === 'started') Object.assign(run, { verdict: 'excluded', excludedReason: 'the runner was stopped' });
  }
}

export async function cost(root, { group, runs, claude, ledger, log }) {
  if (!GROUPS.includes(group)) throw new UsageError(`--group must be one of ${GROUPS.join(', ')}`);
  const config = readConfig(root);
  if (!Number.isInteger(runs) || runs < 1 || runs > config.runs) throw new UsageError(`--runs must be 1 to ${config.runs}`);
  const limitUsd = group === 'pilot' ? config.pilotLimitUsd : config.limitUsd;
  const { model, effort, subagentModel } = config;
  const item = readScenario(root, 'fixed', { model, effort, subagentModel, limitUsd });
  const commit = cleanCommit(root);
  checkVersion(claude, config.claudeCodeVersion);
  const inputs = experimentHashes(root, item.fixture);
  const names = loadedPlugins(item.uses, root);
  const plugins = pluginFacts(names, root);

  let state = readGroup(root, group);
  if (group === 'optimized') {
    const baseline = readGroup(root, 'baseline');
    if (!baseline || baseline.runs.filter(isCounted).length < config.runs) throw new UsageError('the baseline is not complete');
    closeOpenRuns(baseline, ledger);
    saveGroup(root, baseline);
    requireSame(baseline.inputs, inputs, 'the optimized group must have the same inputs as the baseline');
    requireOnlyChanged(root, baseline.commit, OPTIMIZATION, 'the optimized group');
    if (baseline.plugins['sdd-engineering'].contentHash === plugins['sdd-engineering'].contentHash) throw new UsageError('sdd-engineering is the same as in the baseline, so there is nothing to compare');
  }
  if (state) {
    try {
      requireSame({ ...state.inputs, ...state.plugins }, { ...inputs, ...plugins }, `group ${group}`);
      requireOnlyChanged(root, state.commit, RESULTS, `group ${group}`);
      closeOpenRuns(state, ledger);
      saveGroup(root, state);
    } catch (error) {
      if (group !== 'pilot' || state.runs.some((run) => run.costUsd === null)) throw error;
      // A pilot is for calibration, so it may be repeated with other settings. The old one is kept.
      const old = Array.from({ length: 20 }, (_, i) => groupFile(root, `pilot-${i + 1}`)).find((file) => !existsSync(file));
      renameSync(groupFile(root, 'pilot'), old);
      state = null;
    }
  }
  state ??= { schemaVersion: 1, group, startedAt: new Date().toISOString(), commit, claudeCodeVersion: config.claudeCodeVersion, model, effort, subagentModel, limitUsd, inputs, plugins, runs: [] };

  const copies = copyPlugins(names, root, plugins);
  let excludedInRow = 0;
  try {
    while (state.runs.filter(isCounted).length < runs) {
      if (isStopping()) return 1;
      if (excludedInRow === 2) {
        log('two runs in a row ended because of a network, service or limit failure. Start the same command again later.');
        return 1;
      }
      const number = state.runs.length + 1;
      let spendId;
      try {
        spendId = ledger.reserve(`cost ${group}: run ${number}`, limitUsd);
      } catch (error) {
        if (!(error instanceof BudgetError)) throw error;
        log(error.message);
        return 3;
      }
      const startedAt = new Date().toISOString();
      const dir = `cost-${group}-${number}-${spendId}`;
      // Written before the start, so that a run that is cut off cannot disappear from the results.
      const entry = { number, startedAt, spendId, dir, verdict: 'started', costUsd: null };
      state.runs.push(entry);
      saveGroup(root, state);
      const runDir = join(root, '.eval-runs', dir);
      const workspace = makeWorkspace(join(root, EVALS, 'fixtures', item.fixture), join(item.dir, 'files'));
      const run = await runSession({
        claude, runDir, cwd: workspace, item, limitUsd,
        pluginDirs: names.map((name) => copies.dirs[name]),
        expected: { version: config.claudeCodeVersion, model, plugins },
      });
      rmSync(workspace, { recursive: true, force: true });
      settle(ledger, spendId, run, log);
      if (!run) Object.assign(entry, { verdict: 'excluded', excludedReason: 'the runner was stopped', costUsd: 0 });
      else {
        const { result } = gradeRun(runDir, item);
        Object.assign(entry, result, { apiCalls: run.apiCalls, toolCalls: run.toolCalls, tokens: run.tokens });
        if (run.setup) Object.assign(entry, { verdict: 'excluded', excludedReason: 'wrong setup' });
      }
      saveGroup(root, state);
      ledger.publish();
      log(`${group} run ${number}: ${entry.verdict}, $${entry.costUsd ?? 'unknown'}${entry.excludedReason ? `, ${entry.excludedReason}` : ''}`);
      for (const check of (entry.checks ?? []).filter((one) => !one.passed)) log(`  ${check.id}: ${check.detail}${check.critical ? ` [critical: ${check.critical}]` : ''}`);
      if (run?.setup) throw new UsageError(run.setup);
      excludedInRow = entry.verdict === 'excluded' ? excludedInRow + 1 : 0;
      if (entry.costUsd === null) return 1;
    }
  } finally {
    copies.remove();
    ledger.publish();
  }
  if (group === 'pilot') logGate(state, log);
  return 0;
}

/** Budget gate of the plan: both groups and the other required items must fit after the pilot. */
function logGate(state, log) {
  const c = Math.max(...state.runs.filter(isCounted).map((run) => run.costUsd));
  const need = round(10 * c + 22);
  log(`budget gate: 10 x $${c} + $22 = $${need}, ${need > 39 ? 'over $39: repeat the pilot with effort low, then with Haiku' : 'at most $39: go on with this configuration'}`);
}

// ---------------------------------------------------------------- judge

const flat = (text) => text.replace(/\s+/g, ' ').trim();

/** The spec and the plan that a stored run wrote; null when there is none. */
function documents(runDir) {
  const turns = loadRun(runDir).turns.length;
  const before = readTree(join(runDir, 'files/turn-0'));
  const now = readTree(join(runDir, `files/turn-${turns}`));
  const made = [...now.files.keys()].filter((path) => !before.files.has(path) && path.endsWith('.md'));
  const read = (path) => (path ? readFileSync(join(now.dir, path), 'utf8') : null);
  return { plan: read(made.find((path) => path.endsWith('.plan.md'))), spec: read(made.find((path) => !path.endsWith('.plan.md'))) };
}

/** Asks one model with one fixed prompt for quotes. A person confirms or rejects each finding. */
export async function judge(root, { group, claude, ledger, log }) {
  const state = readGroup(root, group);
  if (!state) throw new UsageError(`group ${group} has no runs`);
  const config = readConfig(root);
  const item = readScenario(root, 'fixed');
  requireSame(state.inputs, experimentHashes(root, item.fixture), `group ${group}`);
  checkVersion(claude, config.claudeCodeVersion);
  const prompt = readFileSync(join(root, EVALS, 'judge/prompt.md'), 'utf8');
  const schema = JSON.stringify(readJson(join(root, EVALS, 'judge/schema.json')));
  const { model, effort, limitUsd } = config.judge;
  let code = 0;
  for (const run of state.runs.filter((entry) => isCounted(entry) && !entry.judge)) {
    if (isStopping()) return 1;
    const runDir = join(root, '.eval-runs', run.dir);
    const { spec, plan } = documents(runDir);
    if (!spec && !plan) run.judge = { findings: [] };
    else {
      const messages = item.turns.map((turn, i) => `<message number="${i + 1}">\n${turn.prompt}\n</message>`).join('\n');
      const input = `<user_messages>\n${messages}\n</user_messages>\n<spec>\n${spec ?? 'There is no spec.'}\n</spec>\n<plan>\n${plan ?? 'There is no plan.'}\n</plan>\n`;
      let spendId;
      try {
        spendId = ledger.reserve(`judge ${group}: run ${run.number}`, limitUsd);
      } catch (error) {
        if (!(error instanceof BudgetError)) throw error;
        log(error.message);
        return 3;
      }
      const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'judge-')));
      const { text } = await start(
        claude,
        ['-p', '--model', model, '--effort', effort, '--system-prompt', prompt, '--tools', '', '--json-schema', schema, '--output-format', 'json',
          '--setting-sources', 'project', '--strict-mcp-config', '--max-budget-usd', String(limitUsd)],
        { cwd, env: runEnv(), input },
      );
      rmSync(cwd, { recursive: true, force: true });
      const answer = judgeAnswer(text);
      settle(ledger, spendId, { costUsd: answer.costUsd }, log);
      ledger.publish();
      if (!answer.findings) {
        log(`run ${run.number}: the judge gave no answer${answer.reason ? ` (${answer.reason})` : ''}. Start the command again.`);
        code = 1;
        continue;
      }
      writeJson(join(runDir, 'judge.json'), answer.findings);
      run.judge = {
        costUsd: answer.costUsd,
        // Quotes stay on this machine. The published file says only what a person decided.
        findings: answer.findings.map((finding, i) => ({
          id: `f${i + 1}`,
          kind: finding.kind,
          file: finding.file,
          quoteFound: flat((finding.file === 'spec' ? spec : plan) ?? '').includes(flat(finding.quote)),
          decision: null,
          reason: null,
        })),
      };
      answer.findings.forEach((finding, i) => log(`run ${run.number} f${i + 1} ${finding.kind} in the ${finding.file}: "${finding.quote}" (${finding.reason})`));
    }
    saveGroup(root, state);
    log(`run ${run.number}: ${run.judge.findings.length} findings to confirm or reject`);
  }
  return code;
}

function judgeAnswer(text) {
  try {
    const answer = JSON.parse(text);
    const costUsd = Number.isFinite(answer.total_cost_usd) ? answer.total_cost_usd : null;
    const findings = answer.is_error ? null : answer.structured_output?.findings;
    const valid = Array.isArray(findings) && findings.every((item) => ['added-requirement', 'invented-answer'].includes(item.kind) && ['spec', 'plan'].includes(item.file) && typeof item.quote === 'string');
    const failure = { isError: true, subtype: answer.subtype, apiErrorStatus: answer.api_error_status, text: String(answer.result ?? ''), errors: '' };
    return { costUsd, findings: valid ? findings : null, reason: valid ? null : (serviceFailure({ result: failure }) ?? answer.subtype) };
  } catch {
    return { costUsd: null, findings: null, reason: 'no JSON' };
  }
}

export function decide(root, { group, run: number, finding: id, decision, reason, log }) {
  const state = readGroup(root, group);
  const finding = state?.runs.find((run) => run.number === number)?.judge?.findings.find((item) => item.id === id);
  if (!finding) throw new UsageError(`no finding ${id} in run ${number} of ${group}`);
  if (!reason?.trim()) throw new UsageError('--reason is required');
  if (decision === 'confirmed' && !finding.quoteFound) throw new UsageError('the quote is not in the file, so this finding cannot be confirmed');
  Object.assign(finding, { decision, reason });
  saveGroup(root, state);
  log(`${group} run ${number} ${id}: ${decision}`);
  return 0;
}

// ---------------------------------------------------------------- report

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Kinds of critical errors of a run: automatic ones and findings of the judge that a person confirmed. */
export const criticalErrors = (run) => [
  ...new Set([
    ...(run.checks ?? []).flatMap((check) => check.critical ?? []),
    ...(run.judge?.findings ?? []).filter((finding) => finding.decision === 'confirmed').map((finding) => finding.kind),
  ]),
];

export function summarize(state) {
  const counted = state.runs.filter(isCounted);
  const undecided = counted.filter((run) => !run.judge || run.judge.findings.some((finding) => !finding.decision)).map((run) => run.number);
  if (undecided.length) throw new UsageError(`${state.group}: run ${undecided.join(', ')} has no judge result, or a finding without a decision`);
  if (state.runs.some((run) => run.costUsd === null)) throw new UsageError(`${state.group}: the cost of a run is unknown`);
  const successful = counted.filter((run) => run.verdict === 'pass' && criticalErrors(run).length === 0);
  const costs = counted.map((run) => run.costUsd);
  const total = sum(costs);
  return {
    counted: counted.length,
    excluded: state.runs.filter((run) => run.verdict === 'excluded'),
    successful: successful.length,
    critical: counted.reduce((count, run) => count + criticalErrors(run).length, 0),
    total,
    medianCost: counted.length ? median(costs) : null,
    lowestCost: counted.length ? Math.min(...costs) : null,
    medianDuration: counted.length ? median(counted.map((run) => run.durationMs)) : null,
    lowestDuration: counted.length ? Math.min(...counted.map((run) => run.durationMs)) : null,
    costPerSuccess: successful.length ? total / successful.length : null,
    judgeCost: sum(state.runs.map((run) => run.judge?.costUsd ?? 0)),
  };
}

/** The rules of AC-62 and AC-63. A saving is claimed only for a kept optimization and complete groups. */
export function compare(baseline, optimized, runs) {
  const complete = baseline.counted === runs && optimized.counted === runs;
  const kept = complete && optimized.successful >= baseline.successful && optimized.critical <= baseline.critical;
  return {
    complete,
    kept,
    costSaving: kept && optimized.medianCost < baseline.lowestCost,
    latencySaving: kept && optimized.medianDuration < baseline.lowestDuration,
  };
}

const usd = (value) => (value === null ? 'not defined' : `$${value.toFixed(3)}`);
const seconds = (value) => (value === null ? 'not defined' : `${Math.round(value / 1000)} s`);
const thousands = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, ',');
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');
const tokenSum = (runs, kind) => runs.reduce((total, run) => total + Object.values(run.tokens ?? {}).reduce((part, usage) => part + usage[kind], 0), 0);

function costReport(root) {
  const { runs: wanted } = readConfig(root);
  const groups = ['baseline', 'optimized'].map((name) => readGroup(root, name)).filter(Boolean);
  if (!groups.some((state) => state.group === 'baseline')) throw new UsageError('there is no baseline');
  const facts = groups.map(summarize);
  const counted = groups.map((state) => state.runs.filter(isCounted));
  const row = (name, value) => [name, ...groups.map((state, i) => value(state, facts[i], counted[i]))];
  const parts = [
    '_Written by `npm run evals -- report`. Do not edit this block. All costs are estimates by Claude Code, not a bill._',
    table(['', ...groups.map((state) => (state.group === 'baseline' ? 'Baseline' : 'After the optimization'))], [
      row('Commit', (state) => `\`${state.commit.slice(0, 7)}\``),
      row('Plugins', (state) => Object.entries(state.plugins).map(([name, fact]) => `${name} ${fact.version} (\`${fact.contentHash.slice(0, 8)}\`)`).join('<br>')),
      row('Model, effort', (state) => `${state.model}, ${state.effort ?? 'default'}`),
      row('Models that ran', (_, __, list) => [...new Set(list.flatMap((run) => Object.keys(run.tokens ?? {})))].sort().join('<br>')),
      row('Claude Code', (state) => state.claudeCodeVersion),
      row('Counted runs', (_, fact) => fact.counted),
      row('Successful runs', (_, fact) => `${fact.successful} of ${fact.counted}`),
      row('Critical errors', (_, fact) => fact.critical),
      row('Cost of all counted runs', (_, fact) => usd(fact.total)),
      row('Cost per successful workflow', (_, fact) => usd(fact.costPerSuccess)),
      row('Median cost of a run', (_, fact) => usd(fact.medianCost)),
      row('Lowest cost of a run', (_, fact) => usd(fact.lowestCost)),
      row('Median latency', (_, fact) => seconds(fact.medianDuration)),
      row('Lowest latency', (_, fact) => seconds(fact.lowestDuration)),
      ...[['Input tokens', 'input'], ['Output tokens', 'output'], ['Cache read tokens', 'cacheRead'], ['Cache write tokens', 'cacheWrite']].map(([name, kind]) =>
        row(`${name}, all counted runs`, (_, __, list) => thousands(tokenSum(list, kind)))),
      row('API calls, all counted runs', (_, __, list) => thousands(list.reduce((total, run) => total + run.apiCalls, 0))),
      row('Tool calls, all counted runs', (_, __, list) => thousands(list.reduce((total, run) => total + run.toolCalls, 0))),
      row('Cost of the judge, not included above', (_, fact) => usd(fact.judgeCost)),
    ]),
    '**Every run**',
    table(['Group', 'Run', 'Result', 'Cost', 'Latency', 'API calls', 'Tool calls', 'Tokens in / out / cache read / cache write', 'Failed checks and critical errors'],
      groups.flatMap((state) => state.runs.map((run) => [
        state.group,
        run.number,
        run.verdict === 'excluded' ? `not counted, replaced: ${run.excludedReason}` : run.verdict === 'pass' && !criticalErrors(run).length ? 'successful' : 'failed',
        usd(run.costUsd),
        seconds(run.durationMs ?? null),
        run.apiCalls ?? '-',
        run.toolCalls ?? '-',
        ['input', 'output', 'cacheRead', 'cacheWrite'].map((kind) => thousands(tokenSum([run], kind))).join(' / '),
        [...(run.checks ?? []).filter((check) => !check.passed).map((check) => check.id), ...criticalErrors(run).map((kind) => `critical: ${kind}`)].join(', ') || '-',
      ]))),
    '**Conclusion**',
    conclusion(facts, wanted),
  ];
  return parts.join('\n\n');
}

function conclusion([baseline, optimized], wanted) {
  if (!optimized) return `The comparison group was not run. No saving is claimed.`;
  const { complete, kept, costSaving, latencySaving } = compare(baseline, optimized, wanted);
  if (!complete) return `The groups are not complete (${baseline.counted} and ${optimized.counted} of ${wanted} counted runs). No saving is claimed.`;
  const decision = `The optimization is ${kept ? 'kept' : 'reverted'}: ${optimized.successful} successful runs against ${baseline.successful}, ${optimized.critical} critical errors against ${baseline.critical}.`;
  if (!kept) return `${decision} No saving was shown.`;
  const line = (name, saving, after, lowest) =>
    saving
      ? `${name}: a saving was shown. The median after the optimization (${after}) is below the lowest single run of the baseline (${lowest}).`
      : `${name}: no saving was shown. The median after the optimization (${after}) is not below the lowest single run of the baseline (${lowest}).`;
  return [
    decision,
    line('Cost', costSaving, usd(optimized.medianCost), usd(baseline.lowestCost)),
    line('Latency', latencySaving, seconds(optimized.medianDuration), seconds(baseline.lowestDuration)),
  ].join('\n\n');
}

function fullReport(root) {
  const full = readGroup(root, 'full');
  if (!full) return 'The full workflow was not measured yet.';
  return [
    '_Written by `npm run evals -- report`. This is one run in the demo project. It is not part of the comparison above. The cost is an estimate by Claude Code, not a bill._',
    table(['Date', 'Plugins', 'Model, effort', 'Result', 'Cost', 'Latency', 'API calls', 'Tool calls'], [[
      full.date,
      Object.entries(full.plugins).map(([name, fact]) => `${name} ${fact.version}`).join('<br>'),
      `${full.model}, ${full.effort}`,
      full.verdict === 'pass' ? 'all checks passed' : `failed checks: ${full.checks.filter((check) => !check.passed).map((check) => check.id).join(', ') || 'none'}`,
      usd(full.costUsd), seconds(full.durationMs), full.apiCalls, full.toolCalls,
    ]]),
  ].join('\n\n');
}

export const MARKERS = { cost: costReport, full: fullReport };

/** Fills the blocks <!-- evals:cost:start --> ... <!-- evals:cost:end --> and evals:full in docs/COST-BASELINE.md. */
export function report(root, { log }) {
  const file = join(root, 'docs/COST-BASELINE.md');
  let text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  for (const [name, write] of Object.entries(MARKERS)) {
    const [start, end] = ['start', 'end'].map((side) => `<!-- evals:${name}:${side} -->`);
    const [from, to] = [text.indexOf(start), text.indexOf(end)];
    if (from === -1 || to < from) throw new UsageError(`docs/COST-BASELINE.md needs the lines ${start} and ${end}`);
    text = `${text.slice(0, from + start.length)}\n\n${write(root)}\n\n${text.slice(to)}`;
  }
  writeText(file, text);
  log(MARKERS.cost(root));
  return 0;
}
