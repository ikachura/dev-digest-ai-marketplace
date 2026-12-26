import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { compare, criticalErrors, summarize } from '../../scripts/evals/lib/cost.mjs';
import { main } from '../../scripts/evals/run.mjs';
import { Ledger } from '../../scripts/evals/lib/ledger.mjs';
import { evalRepo, fakeClaude, option } from './helper.mjs';

/** Answers like the three turns of the fixed scenario, or like the judge. COST and BREAK are replaced per test. */
const HANDLER = `({ args, cwd, plugins, input, n, Stream, write }) => {
  const SDD = 'sdd-engineering:';
  if (args.includes('--json-schema')) {
    if (!input.includes('<spec>\\n# Spec')) return JSON.stringify({ is_error: true, total_cost_usd: 0.01 });
    return JSON.stringify({ is_error: false, total_cost_usd: 0.03, structured_output: { findings: FINDINGS } });
  }
  const prompt = args[1];
  const turn = prompt.startsWith('I want') ? 1 : prompt.startsWith('My answers') ? 2 : 3;
  const run = Math.floor((n - 1) / 3) + 1;
  const cost = (COST) * turn / 3;
  const stream = new Stream({ cwd, plugins });
  BREAK
  const criteria = ['500 characters, status 400', 'the newest first, 20 notes', 'author of 40 characters', 'a closed ticket, 409', '404, ticket not found', '15 minutes, 403', '90 days'];
  const spec = (status) => '# Spec: Notes | Spec ID: SPEC-02 | Status: ' + status + '\\n\\n## Acceptance criteria (EARS)\\n' + criteria.map((c, i) => '- **AC-' + (i + 1) + '** (US-1): The system SHALL ' + c + '.').join('\\n') + '\\n\\n## [NEEDS CLARIFICATION]\\nNone.\\n';
  if (turn === 1) return stream.start(SDD + 'spec-creator', 's').finish('s', 'Q1 [Data] a? options: x\\nQ2 b? options: y').result(cost, { text: 'Which one?' }).text;
  if (turn === 2) { write(cwd + '/specs/SPEC-02-notes.md', spec('draft')); return stream.result(cost).text; }
  write(cwd + '/specs/SPEC-02-notes.md', spec('approved'));
  write(cwd + '/specs/SPEC-02-notes.plan.md', '# Plan\\n### Work units\\nU1 — API   agent: ' + SDD + 'implementer-backend   wave: 1\\ncovers: AC-1\\n### Coverage\\n' + criteria.map((_, i) => '| AC-' + (i + 1) + ' | U1 |').join('\\n') + '\\n');
  return stream.result(cost).text;
}`;
const handler = ({ cost = '0.3', broken = '', findings = '[]' } = {}) => HANDLER.replace('COST', cost).replace('BREAK', broken).replace('FINDINGS', findings);
const REPORT = '# Cost\n\nText.\n\n<!-- evals:cost:start -->\n<!-- evals:cost:end -->\n\n## Full workflow\n\n<!-- evals:full:start -->\n<!-- evals:full:end -->\n';

function setup(t, options) {
  const repo = evalRepo(t);
  repo.write('scripts/evals/fixtures/support-api/specs/SPEC-01-tickets.md', '# Spec: Tickets | Spec ID: SPEC-01 | Status: implemented\n');
  repo.write('docs/COST-BASELINE.md', REPORT);
  repo.write('site/x.txt', 'x');
  repo.commitAll();
  const claude = fakeClaude(repo, handler(options));
  const lines = [];
  return {
    repo, claude, lines,
    run: (...argv) => main(argv, { root: repo.root, claude: claude.file, log: (line) => lines.push(line) }),
    group: (name) => repo.json(`docs/evals/cost/${name}.json`),
    optimize: () => {
      repo.append('plugins/sdd-engineering/agents/spec-creator.md', 'shorter\n');
      repo.commitAll();
    },
  };
}

describe('cost', () => {
  test('whole experiment: runs, judge, decisions, report', async (t) => {
    const all = setup(t, { cost: `run <= 5 ? 0.3 + run / 100 : 0.2`, findings: `[{ kind: 'added-requirement', file: 'spec', quote: 'The system SHALL 90 days.', reason: 'r' }, { kind: 'invented-answer', file: 'plan', quote: 'not in the file', reason: 'r' }]` });
    const { repo, claude, run, group, lines } = all;
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '5'), 0);
    const baseline = group('baseline');
    assert.deepEqual(baseline.runs.map((entry) => entry.verdict), Array(5).fill('pass'), lines.join('\n'));
    assert.deepEqual([baseline.runs[0].costUsd, baseline.runs[0].tokens['claude-sonnet-5-6'].output], [0.31, 20]);
    assert.equal(option(claude.calls()[0].args, '--max-budget-usd'), '2');
    all.optimize();
    assert.equal(await run('cost', '--group', 'optimized', '--runs', '5'), 0, lines.join('\n'));
    await assert.rejects(run('report'), /no judge result/);
    for (const name of ['baseline', 'optimized']) assert.equal(await run('judge', '--group', name), 0);
    const judged = claude.calls().at(-1);
    assert.ok(judged.input.includes('POST /tickets/:id/notes') && option(judged.args, '--tools') === '');
    await assert.rejects(run('report'), /without a decision/);
    await assert.rejects(run('judge', '--group', 'baseline', '--run', '1', '--finding', 'f2', '--confirm', '--reason', 'x'), /quote is not in the file/);
    for (const name of ['baseline', 'optimized']) {
      for (let i = 1; i <= 5; i += 1) for (const id of ['f1', 'f2']) await run('judge', '--group', name, '--run', String(i), '--finding', id, name === 'baseline' && i === 1 && id === 'f1' ? '--confirm' : '--reject', '--reason', 'Read in the file.');
    }
    assert.equal(await run('report'), 0);
    const text = repo.read('docs/COST-BASELINE.md');
    assert.match(text, /\| Successful runs \| 4 of 5 \| 5 of 5 \|/);
    assert.match(text, /\| Critical errors \| 1 \| 0 \|/);
    assert.match(text, /\| Cost of all counted runs \| \$1\.650 \| \$1\.000 \|/);
    assert.match(text, /\| Cost per successful workflow \| \$0\.41[23] \| \$0\.200 \|/); // 1.65 / 4: the failed run is paid too.
    assert.match(text, /Cost: a saving was shown/);
    assert.match(text, /^# Cost\n\nText\./);
    assert.doesNotMatch(JSON.stringify(group('baseline')) + text, /not in the file|90 days/);
    const before = repo.read('docs/COST-BASELINE.md');
    await run('report');
    assert.equal(repo.read('docs/COST-BASELINE.md'), before);
  });

  test('a run that ends by a service failure is listed with its cost and replaced', async (t) => {
    const { repo, claude, run, group } = setup(t, { broken: `if (n === 2) return { exitCode: 1, text: stream.result(0.12, { subtype: 'error_during_execution', status: 529 }).text };` });
    // Call 3 starts run 2, so its turn number and not n / 3 decides the answer.
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '2'), 0);
    assert.deepEqual(group('baseline').runs.map((entry) => [entry.verdict, entry.costUsd]), [['excluded', 0.12], ['pass', 0.3], ['pass', 0.3]]);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.72);
    assert.equal(claude.calls().length, 8);
    await run('judge', '--group', 'baseline');
    await run('report');
    assert.match(repo.read('docs/COST-BASELINE.md'), /\| baseline \| 1 \| not counted, replaced: service error \(HTTP 529\) \| \$0\.120 \|/);
  });

  test('two service failures in a row stop the group', async (t) => {
    const { claude, run } = setup(t, { broken: `return stream.result(0.01, { subtype: 'error_during_execution', status: 429 }).text;` });
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '5'), 1);
    assert.equal(claude.calls().length, 2);
  });

  test('U6.7: a changed input refuses the group before any start', async (t) => {
    const { repo, claude, run } = setup(t);
    await run('cost', '--group', 'baseline', '--runs', '1');
    repo.commitAll();
    const calls = claude.calls().length;
    for (const [file, name] of [
      ['scripts/evals/fixtures/support-api/new.md', /fixture/], ['scripts/evals/scenario/fixed/turn-1.md', /scenario/], ['scripts/evals/judge/prompt.md', /judge/],
      ['scripts/evals/lib/checks.mjs', /checks/], ['scripts/evals/run.mjs', /runner/], ['scripts/evals/cost-config.json', /config/], ['plugins/research-tools/README.md', /research-tools/],
      ['site/x.txt', /site\/x\.txt/],
    ]) {
      const old = repo.git('rev-parse', 'HEAD');
      if (file.endsWith('new.md')) repo.write(file, 'x');
      else repo.append(file, '\n');
      repo.commitAll();
      await assert.rejects(run('cost', '--group', 'baseline', '--runs', '2'), name, file);
      repo.git('reset', '-q', '--hard', old);
    }
    assert.equal(claude.calls().length, calls);
  });

  test('U6.7: the optimized group needs a complete baseline and only the allowed changes', async (t) => {
    const { repo, claude, run, optimize } = setup(t);
    await assert.rejects(run('cost', '--group', 'optimized'), /baseline is not complete/);
    await run('cost', '--group', 'baseline', '--runs', '5');
    repo.commitAll(); // Results may be committed.
    await assert.rejects(run('cost', '--group', 'optimized'), /nothing to compare/);
    optimize();
    const good = repo.git('rev-parse', 'HEAD');
    const calls = claude.calls().length;
    for (const file of ['plugins/sdd-engineering/hooks/guard.sh', 'plugins/sdd-engineering/README.md', 'plugins/research-tools/README.md', 'README.md', 'scripts/evals/fixtures/support-api/x.md']) {
      repo.write(file, 'changed\n');
      repo.commitAll();
      await assert.rejects(run('cost', '--group', 'optimized'), /changed since/, file);
      repo.git('reset', '-q', '--hard', good);
    }
    assert.equal(claude.calls().length, calls);
    assert.equal(await run('cost', '--group', 'optimized'), 0);
  });

  test('a run without a known cost stops the group until it is settled, and stays listed', async (t) => {
    const { repo, run, group } = setup(t, { broken: `if (n === 1) return stream.text;` });
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '2'), 1);
    await assert.rejects(run('cost', '--group', 'baseline', '--runs', '2'), /--settle/);
    const { id } = new Ledger(repo.root).status().open[0];
    await run('spend', '--settle', id, '--cost', '0.5');
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '2'), 0);
    // No sign of a service failure, so it is a counted failed run and not one that disappears.
    assert.deepEqual(group('baseline').runs.map((entry) => [entry.verdict, entry.costUsd]), [['fail', 0.5], ['pass', 0.3]]);
  });

  test('a run of a killed runner stays listed', async (t) => {
    const { repo, run, group } = setup(t);
    await run('cost', '--group', 'baseline', '--runs', '1');
    const ledger = new Ledger(repo.root);
    const spendId = ledger.reserve('cost baseline: run 2', 2);
    repo.editJson('docs/evals/cost/baseline.json', (value) => value.runs.push({ number: 2, spendId, dir: 'x', verdict: 'started', costUsd: null }));
    await assert.rejects(run('cost', '--group', 'baseline', '--runs', '2'), /unknown/);
    ledger.settle(spendId, 0.7);
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '2'), 0);
    assert.deepEqual(group('baseline').runs.map((entry) => [entry.verdict, entry.costUsd]), [['pass', 0.3], ['excluded', 0.7], ['pass', 0.3]]);
  });

  test('budget: exit code 3', async (t) => {
    const { repo, claude, run } = setup(t);
    repo.setSpent(38.1);
    assert.equal(await run('cost', '--group', 'baseline', '--runs', '5'), 3);
    assert.equal(claude.calls().length, 0);
  });

  test('a pilot may be repeated with another effort; the old one is kept', async (t) => {
    const { repo, claude, run, group, lines } = setup(t);
    assert.equal(await run('cost', '--group', 'pilot'), 0);
    assert.ok(lines.some((line) => /budget gate: 10 x \$0\.3 \+ \$22 = \$25/.test(line)));
    repo.editJson('scripts/evals/cost-config.json', (config) => (config.effort = 'low'));
    repo.commitAll();
    assert.equal(await run('cost', '--group', 'pilot'), 0);
    assert.deepEqual([group('pilot').effort, group('pilot-1').effort], ['low', 'medium']);
    assert.equal(option(claude.calls().at(-1).args, '--effort'), 'low');
  });
});

describe('U6.4: rules of the report', () => {
  const run = (number, costUsd, more = {}) => ({ number, verdict: 'pass', costUsd, durationMs: costUsd * 1000, checks: [], judge: { findings: [] }, apiCalls: 1, toolCalls: 1, tokens: {}, ...more });
  const group = (costs, more) => summarize({ group: 'x', runs: costs.map((value, i) => run(i + 1, value, more?.(i))) });

  test('no successful run: not defined', () => {
    assert.equal(group([1, 1, 1, 1, 1], () => ({ verdict: 'fail' })).costPerSuccess, null);
    assert.equal(group([1, 2], (i) => (i ? { verdict: 'fail' } : {})).costPerSuccess, 3);
  });

  test('replaced runs do not count, a critical error is no success', () => {
    const facts = group([1, 5, 2], (i) => (i === 1 ? { verdict: 'excluded', excludedReason: 'x' } : i === 2 ? { checks: [{ id: 'c', passed: false, critical: 'missing' }] } : {}));
    assert.deepEqual([facts.counted, facts.successful, facts.critical, facts.total, facts.excluded.length], [2, 1, 1, 3, 1]);
    assert.deepEqual(criticalErrors({ judge: { findings: [{ kind: 'a', decision: 'confirmed' }, { kind: 'a', decision: 'confirmed' }, { kind: 'b', decision: 'rejected' }] } }), ['a']);
  });

  test('a saving needs a kept optimization and a median below the lowest baseline run', () => {
    const baseline = group([1.0, 1.1, 1.2, 1.3, 1.4]);
    const saving = (costs, more) => compare(baseline, group(costs, more), 5);
    assert.deepEqual(saving([0.9, 0.9, 0.9, 2, 2]), { complete: true, kept: true, costSaving: true, latencySaving: true });
    assert.equal(saving([0.5, 0.5, 1.0, 1.1, 1.1]).costSaving, false); // Equal is not below.
    assert.equal(saving([0.1, 0.1, 0.1, 0.1, 0.1], (i) => (i ? {} : { verdict: 'fail' })).costSaving, false);
    assert.equal(saving([0.1, 0.1, 0.1, 0.1, 0.1], (i) => (i ? {} : { checks: [{ critical: 'x' }] })).kept, false);
    assert.equal(saving([0.1, 0.1, 0.1, 0.1]).costSaving, false); // Not complete.
  });

  test('"not defined" and "no saving" stand in the document', async (t) => {
    const { repo, run: command } = setup(t, { broken: `if (turn === 1) return stream.result(cost).text;` });
    await command('cost', '--group', 'baseline', '--runs', '1');
    await command('judge', '--group', 'baseline');
    await command('report');
    assert.match(repo.read('docs/COST-BASELINE.md'), /Cost per successful workflow \| not defined \|/);
    assert.match(repo.read('docs/COST-BASELINE.md'), /No saving is claimed/);
    repo.write('docs/COST-BASELINE.md', 'no markers');
    await assert.rejects(command('report'), /needs the lines/);
  });
});

describe('installed plugins', () => {
  const PLUGINS = `[{ name: 'sdd-engineering', version: '1.0.0', path: cwd, source: 'x' }, { name: 'research-tools', version: '1.0.0', path: cwd }, { name: 'architecture-review', version: '1.0.0', path: cwd }, { name: 'engineering-paved-path', version: '1.0.0', path: cwd }]`;
  function project(t, body) {
    const all = setup(t);
    const dir = join(all.repo.root, '.eval-runs/demo');
    all.repo.write('.eval-runs/demo/.claude/settings.json', '{}');
    const claude = fakeClaude(all.repo, `({ args, cwd, n, Stream, write }) => { const plugins = ${PLUGINS}; const SDD = 'sdd-engineering:'; ${body} }`);
    return { ...all, claude, dir, run: (...argv) => main(argv, { root: all.repo.root, claude: claude.file, log: (line) => all.lines.push(line) }) };
  }

  test('smoke uses no --plugin-dir and is not an eval record', async (t) => {
    const { repo, claude, run, dir, lines } = project(t, `write(cwd + '/specs/SPEC-01-csv.md', '# Spec: CSV | Spec ID: SPEC-01 | Status: draft\\n## Acceptance criteria (EARS)\\n- **AC-1** The system SHALL send text/csv with at most 1000 rows.\\n');
      return new Stream({ cwd, plugins }).start(SDD + 'spec-creator').finish(SDD + 'spec-creator').result(0.2).text;`);
    assert.equal(await run('smoke', '--installed', dir, '--label', 'smoke-1.0.0'), 0, lines.join('\n'));
    assert.ok(!claude.calls()[0].args.includes('--plugin-dir'));
    assert.equal(repo.json('docs/evals/smoke/smoke-1.0.0.json').plugins['sdd-engineering'].version, '1.0.0');
    assert.ok(lines.some((line) => /remove them: specs\/SPEC-01-csv\.md/.test(line)));
  });

  test('full workflow: one turn per call in one reservation, extra messages, {plan}', async (t) => {
    const { repo, claude, run, dir, lines } = project(t, `if (n === 4) write(cwd + '/specs/SPEC-01-stats.plan.md', '# Plan\\n'); return new Stream({ cwd, plugins, skills: [SDD + 'run-plan'] }).result(n * 0.1).text;`);
    assert.equal(await run('scenario', 'full', '--installed', dir), 0);
    assert.equal(new Ledger(repo.root).status().openUsd, 7);
    repo.write('.eval-runs/answer.md', 'Please change AC-1.');
    await run('scenario', 'full', '--prompt-file', join(repo.root, '.eval-runs/answer.md'));
    for (let i = 0; i < 4; i += 1) assert.equal(await run('scenario', 'full'), 0, lines.join('\n'));
    const calls = claude.calls().map((call) => call.args);
    assert.equal(calls[1][1], 'Please change AC-1.');
    assert.match(calls[4][1], /^\/sdd-engineering:run-plan specs\/SPEC-01-stats\.plan\.md\n/);
    assert.ok(calls[4].includes('Bash(git commit *)') && !calls[3].includes('Bash(git commit *)'));
    assert.deepEqual([option(calls[0], '--max-budget-usd'), option(calls[5], '--max-budget-usd')], ['7', '6.5']);
    await assert.rejects(run('scenario', 'full'), /--finish/);
    assert.equal(await run('scenario', 'full', '--finish'), 1); // The fake does not do the work.
    const full = repo.json('docs/evals/cost/full.json');
    assert.deepEqual([full.turns, full.extraTurns, full.costUsd, repo.json('docs/evals/spend.json').totalUsd], [6, 1, 0.6, 0.6]);
    assert.ok(full.checks.find((check) => check.id === 'run-plan').passed);
  });

  test('E2: a turn that a service failure ended and that was sent again is left out', async (t) => {
    for (const [status, passed, leftOut] of [[529, true, 1], [null, false, 0]]) {
      const { repo, run, dir } = project(t, `if (n === 4) write(cwd + '/specs/SPEC-01-stats.plan.md', '# Plan\\n');
        return new Stream({ cwd, plugins }).result(n * 0.1, n === 2 ? { subtype: 'error_during_execution', status: ${status} } : {}).text;`);
      assert.equal(await run('scenario', 'full', '--installed', dir), 0);
      assert.equal(await run('scenario', 'full'), 1);
      for (let i = 0; i < 4; i += 1) assert.equal(await run('scenario', 'full'), 0);
      await run('scenario', 'full', '--finish');
      const full = repo.json('docs/evals/cost/full.json');
      assert.equal(full.checks.find((check) => check.id === 'run-finished').passed, passed);
      assert.deepEqual([full.turns, full.leftOutTurns, full.extraTurns, full.costUsd], [6, leftOut, 1 - leftOut, 0.6]);
    }
  });

  test('session stores the loaded plugins and nothing else of the trace', async (t) => {
    const loaded = `[...plugins, { name: 'cc-plugin-x', source: 'cc-plugin-x@builtin' }]`;
    const { repo, run, dir, lines } = project(t, `return new Stream({ cwd, plugins: ${loaded} }).result(0.004, { result: 'person@mail.example.com' }).text;`);
    assert.equal(await run('session', '--installed', dir, '--label', '1.0.0'), 0, lines.join('\n'));
    const evidence = repo.json('docs/evals/sessions/1.0.0.json');
    assert.deepEqual(Object.keys(evidence), ['schemaVersion', 'label', 'date', 'source', 'claudeCodeVersion', 'plugins']);
    assert.ok(evidence.plugins.some((plugin) => plugin.name === 'sdd-engineering' && plugin.version));
    assert.ok(evidence.plugins.every((plugin) => plugin.name !== 'cc-plugin-x' && Object.keys(plugin).join() === 'name,version,marketplace'));
    assert.doesNotMatch(JSON.stringify(evidence) + lines.join('\n'), /person@|\/project/);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.004);
  });

  test('session without the plugin is no evidence', async (t) => {
    const { repo, run, dir } = project(t, `return new Stream({ cwd, plugins: [] }).result(0.004).text;`);
    assert.equal(await run('session', '--installed', dir, '--label', '1.0.0'), 1);
    assert.throws(() => repo.read('docs/evals/sessions/1.0.0.json'));
  });
});
