// Runs eval cases and writes one record per batch. Also decides whether an old result still counts (AC-54, AC-55, D9).
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions, contentHash, readJson, readManifest } from '../../lib/plugins.mjs';
import { caseHash, inputHash, isDue, loadCases, loadedPlugins, pluginFacts } from './cases.mjs';
import { checkVersion, copyPlugins, gradeRun, isStopping, makeWorkspace, runSession } from './claude.mjs';
import { BudgetError, UsageError, cleanCommit, exists, publishJson, sum, today, writeJson } from './util.mjs';

export const RECORDS = 'docs/evals/records';
export const readConfig = (root) => readJson(join(root, 'scripts/evals/cost-config.json'));

/** All records, oldest first. */
export function readRecords(root) {
  const dir = join(root, RECORDS);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({ ...readJson(join(dir, file)), path: `${RECORDS}/${file}` }))
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
}

/** The newest result of a case, or null. A case that never started in a batch has no result there. */
export function newestResult(records, id) {
  for (const record of records.toReversed()) {
    const entry = record.cases.find((item) => item.id === id && item.runs.length > 0);
    if (entry) return { record, entry };
  }
  return null;
}

/** Why the newest result does not count for the content of today, or null. `facts` are the plugins that must be equal. */
export function resultProblem(newest, hash, facts) {
  if (!newest) return 'no recorded result';
  const { record, entry } = newest;
  if (entry.verdict !== 'pass') return `the newest result (${record.id}) is ${entry.verdict}`;
  if (entry.caseHash !== hash) return `the case, its fixture or the grading code changed after ${record.id}`;
  for (const [name, fact] of Object.entries(facts)) {
    if (!entry.plugins.includes(name)) return `${record.id} did not load ${name}`;
    if (record.plugins[name]?.contentHash !== fact.contentHash) return `the content of ${name} changed after ${record.id}`;
  }
  return null;
}

const verdictOf = (runs, wanted) => {
  const counted = runs.filter((run) => run.verdict !== 'excluded');
  if (!runs.length) return 'not-run';
  if (counted.some((run) => run.verdict !== 'pass')) return 'fail';
  return counted.length < wanted ? 'unfinished' : 'pass';
};

export function recordId(root, label, now = new Date()) {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(label ?? '')) throw new UsageError('--label is required: a-z, 0-9, dots and hyphens');
  const id = `${today(now)}-${label}`;
  if (existsSync(join(root, RECORDS, `${id}.json`)) || exists(join(root, '.eval-runs', id))) {
    throw new UsageError(`${id} exists already. Results are never overwritten: use another label`);
  }
  return id;
}

/** What a batch would do. `suite` leaves out cases whose newest result still counts. */
export function planBatch(root, { ids = null, pluginRoot = root } = {}) {
  const cases = loadCases(root);
  const unknown = (ids ?? []).filter((id) => !cases.some((item) => item.id === id));
  if (unknown.length) throw new UsageError(`unknown case: ${unknown.join(', ')}`);
  const records = readRecords(root);
  return cases
    .filter((item) => !ids || ids.includes(item.id))
    .map((item) => {
      const plugins = loadedPlugins(item.uses, pluginRoot);
      const hash = caseHash(item, root);
      const entry = { item, plugins, caseHash: hash, action: 'run' };
      if (ids) return entry;
      if (!isDue(item, root)) return { ...entry, action: 'later' };
      const newest = newestResult(records, item.id);
      if (!resultProblem(newest, hash, pluginFacts(plugins, root))) return { ...entry, action: 'carry', record: newest.record.id };
      return entry;
    });
}

export function printPlan(plan, log) {
  for (const { item, plugins, action, record } of plan) {
    const state = { run: 'run', carry: `carried over from ${record}`, later: `from version ${item.since}` }[action];
    log(`${item.id} (${item.owner}): ${item.model}, limit $${item.limitUsd}, ${item.turns.length} turns, ${item.checks.length} checks, fixture ${item.fixture}, loads ${plugins.join(' ')} -> ${state}`);
  }
  const runs = plan.filter((entry) => entry.action === 'run');
  log(`${plan.length} cases, ${runs.length} to run, limits together $${sum(runs.map((entry) => entry.item.limitUsd))}`);
}

/** Runs the planned cases and writes the record and the ledger together. Returns the exit code. */
export async function runBatch(root, { plan, label, claude, ledger, pluginRoot = root, concurrency = 1, runs = 1, kind = 'case', log }) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 3) throw new UsageError('--concurrency must be 1, 2 or 3');
  if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new UsageError('--runs must be 1 to 5');
  const id = recordId(root, label);
  const { claudeCodeVersion } = readConfig(root);
  const due = plan.filter((entry) => entry.action === 'run');
  const commit = cleanCommit(root);
  checkVersion(claude, claudeCodeVersion);
  const names = [...new Set(due.flatMap((entry) => entry.plugins))].sort();
  const facts = pluginFacts(names, pluginRoot);
  const startedAt = new Date().toISOString();
  const batchDir = join(root, '.eval-runs', id);
  mkdirSync(batchDir, { recursive: true });

  const results = new Map(due.map((entry) => [entry.item.id, { runs: [], models: new Set() }]));
  const queue = due.flatMap((entry) => Array.from({ length: runs }, (_, i) => ({ ...entry, number: i + 1 })));
  let stop = null;
  const copies = copyPlugins(names, pluginRoot, facts);
  const worker = async () => {
    while (queue.length && !stop && !isStopping()) {
      const { item, plugins, number } = queue.shift();
      const runDir = join(batchDir, `${item.id}-${number}`);
      try {
        const spendId = ledger.reserve(`${kind} ${label}: ${item.id} #${number}`, item.limitUsd);
        const workspace = makeWorkspace(join(root, 'scripts/evals/fixtures', item.fixture), join(item.dir, 'files'));
        const run = await runSession({
          claude, runDir, cwd: workspace, item, limitUsd: item.limitUsd,
          pluginDirs: plugins.map((name) => copies.dirs[name]),
          expected: { version: claudeCodeVersion, model: item.model, plugins: Object.fromEntries(plugins.map((name) => [name, facts[name]])) },
        });
        rmSync(workspace, { recursive: true, force: true });
        settle(ledger, spendId, run, log);
        if (!run) continue;
        if (run.setup) throw new UsageError(`${item.id}: ${run.setup}`);
        writeJson(join(runDir, 'input.json'), { inputHash: inputHash(item, root) });
        const { result } = gradeRun(runDir, item);
        results.get(item.id).runs.push({ number, ...result });
        Object.keys(run.tokens).forEach((model) => results.get(item.id).models.add(model));
        log(`${item.id} #${number}: ${result.verdict}, $${result.costUsd ?? 'unknown'}${result.excludedReason ? `, ${result.excludedReason}` : ''}`);
        for (const check of result.checks.filter((entry) => !entry.passed)) log(`  ${check.id}: ${check.detail}`);
      } catch (error) {
        stop ??= error;
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: concurrency }, worker));
  } finally {
    copies.remove();
  }

  const cases = due.map(({ item, plugins, caseHash: hash }) => {
    const { runs: done, models } = results.get(item.id);
    done.sort((a, b) => a.number - b.number);
    return { id: item.id, caseHash: hash, uses: item.uses, models: [...models].sort(), plugins, verdict: verdictOf(done, runs), runs: done };
  });
  const record = {
    schemaVersion: 1, id, label, date: id.slice(0, 10), startedAt, commit, claudeCodeVersion, runsPerCase: runs,
    partial: cases.some((entry) => entry.verdict === 'not-run' || entry.verdict === 'unfinished'),
    costUsd: sum(cases.flatMap((entry) => entry.runs.map((run) => run.costUsd ?? 0))),
    plugins: facts,
    cases,
    carriedOver: plan.filter((entry) => entry.action === 'carry').map(({ item, record: from }) => ({ id: item.id, record: from })),
  };
  if (cases.some((entry) => entry.runs.length)) {
    publishJson(join(root, RECORDS, `${id}.json`), record);
    log(`${RECORDS}/${id}.json: ${cases.filter((entry) => entry.verdict === 'pass').length} of ${cases.length} cases passed${record.partial ? ', not complete' : ''}`);
  }
  ledger.publish();
  if (stop && !(stop instanceof BudgetError)) throw stop;
  if (stop) {
    log(stop.message);
    return 3;
  }
  return cases.every((entry) => entry.verdict === 'pass') ? 0 : 1;
}

/** Records the cost. An unknown cost leaves the reservation open, so that it counts with its full limit. */
export function settle(ledger, id, run, log) {
  if (!run) ledger.settle(id, 0); // Nothing was started.
  else if (run.costUsd !== null) ledger.settle(id, run.costUsd);
  else log(`the cost of this run is unknown, so its full limit stays reserved: spend --settle ${id} --cost <usd>`);
}

/** Grades stored runs again without a model. Allowed only if nothing but the grading code changed. */
export function regrade(root, id, { label, log }) {
  const records = readRecords(root);
  const original = records.find((record) => record.id === id);
  if (!original) throw new UsageError(`no record ${id}`);
  const source = original.regradeOf ?? original.id;
  const newId = recordId(root, label);
  const cases = loadCases(root);
  // A new time makes a result the newest one, so an old result must not come back over a newer one.
  const isNewest = (entry) => entry.runs.length > 0 && newestResult(records, entry.id).record.id === id;
  const graded = original.cases.filter(isNewest).map((entry) => {
    const item = cases.find((candidate) => candidate.id === entry.id);
    if (!item) throw new UsageError(`${entry.id} does not exist any more`);
    const runs = entry.runs.map(({ number }) => {
      const runDir = join(root, '.eval-runs', source, `${item.id}-${number}`);
      if (!existsSync(join(runDir, 'input.json'))) throw new UsageError(`${item.id}: the stored run is not on this machine`);
      if (readJson(join(runDir, 'input.json')).inputHash !== inputHash(item, root)) throw new UsageError(`${item.id}: the case or its fixture changed, so it must run again`);
      return { number, ...gradeRun(runDir, item).result };
    });
    return { ...entry, caseHash: caseHash(item, root), verdict: verdictOf(runs, original.runsPerCase), runs };
  });
  if (!graded.length) throw new UsageError(`${id} holds no newest result of any case`);
  const { path, ...rest } = original;
  const record = { ...rest, id: newId, label, date: newId.slice(0, 10), startedAt: new Date().toISOString(), regradeOf: source, cases: graded };
  record.partial = graded.length < original.cases.length || graded.some((entry) => entry.verdict === 'unfinished');
  publishJson(join(root, RECORDS, `${newId}.json`), record);
  for (const entry of graded) log(`${entry.id}: ${entry.verdict}`);
  return graded.every((entry) => entry.verdict === 'pass') ? 0 : 1;
}

/**
 * Reasons why plugins/<name> must not be released (AC-55). Every case that loads the plugin, also only as a dependency,
 * needs a newest result that passed on the content of today: of the plugin, its dependencies and the case itself.
 */
export function releaseProblems(root, name) {
  const dir = join(root, 'plugins', name);
  if (!existsSync(dir)) throw new UsageError(`no plugin ${name}`);
  const { version } = readManifest(dir);
  const records = readRecords(root);
  const facts = pluginFacts(loadedPlugins([name], root), root);
  const cases = loadCases(root).filter((item) => loadedPlugins(item.uses, root).includes(name) && isDue(item, root));
  const problems = cases.length ? [] : [`no eval case loads ${name}`];
  for (const item of cases) {
    const problem = resultProblem(newestResult(records, item.id), caseHash(item, root), facts);
    if (problem) problems.push(`${item.id}: ${problem}`);
  }
  const used = records.filter((record) => record.cases.some((entry) => entry.runs.length && entry.plugins.includes(name)));
  const newest = used.at(-1);
  const { lastEval } = readJson(join(dir, 'catalog.json'));
  const expected = newest && { date: newest.date, pluginVersion: newest.plugins[name].version, record: newest.path };
  if (!newest) problems.push(`no recorded result used ${name}`);
  else if (['date', 'pluginVersion', 'record'].some((key) => lastEval?.[key] !== expected[key])) problems.push(`catalog.json: lastEval must be ${JSON.stringify(expected)}`);
  else if (compareVersions(lastEval.pluginVersion, version) !== 0) problems.push(`lastEval is of version ${lastEval.pluginVersion}, not ${version}`);
  // Failed results on the same content stay visible, although the newest one decides.
  const hash = contentHash(dir);
  const notes = used
    .filter((record) => record.plugins[name].contentHash === hash)
    .flatMap((record) => record.cases.filter((entry) => entry.plugins.includes(name) && entry.verdict === 'fail').map((entry) => `${entry.id} failed in ${record.id} on the same content of ${name}`));
  return { version, cases: cases.map((item) => item.id), problems, notes };
}
