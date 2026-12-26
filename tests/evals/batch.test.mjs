import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { checkRelease } from '../../scripts/check-release.mjs';
import { main } from '../../scripts/evals/run.mjs';
import { gradeRun } from '../../scripts/evals/lib/grade.mjs';
import { contentHash } from '../../scripts/lib/plugins.mjs';
import { Ledger } from '../../scripts/evals/lib/ledger.mjs';
import { today } from '../../scripts/evals/lib/util.mjs';
import { evalRepo, fakeClaude, option } from './helper.mjs';

const WRITES = `({ cwd, plugins, Stream, write }) => { write(cwd + '/out.txt', 'x'); return new Stream({ cwd, plugins }).result(0.25).text; }`;
const FAILS = `({ cwd, plugins, Stream }) => new Stream({ cwd, plugins }).result(0.25).text`;
const record = (repo, label) => repo.json(`docs/evals/records/${today()}-${label}.json`);

function setup(t, handler = WRITES) {
  const repo = evalRepo(t);
  const claude = fakeClaude(repo, handler);
  const lines = [];
  const run = (...argv) => main(argv, { root: repo.root, claude: claude.file, log: (line) => lines.push(line) });
  return { repo, claude, lines, run };
}

describe('suite', () => {
  test('records facts, settles the ledger, and carries over what did not change', async (t) => {
    const { repo, claude, lines, run } = setup(t);
    assert.equal(await run('suite', '--label', 'one', '--concurrency', '2'), 0);
    const first = record(repo, 'one');
    assert.equal(first.commit, repo.git('rev-parse', 'HEAD'));
    assert.deepEqual([first.partial, first.costUsd, first.runsPerCase, first.claudeCodeVersion], [false, 0.5, 1, '2.1.352']);
    const sdd = first.cases.find((entry) => entry.id === 'sdd-case');
    assert.deepEqual(sdd.plugins, ['architecture-review', 'engineering-paved-path', 'research-tools', 'sdd-engineering']);
    assert.deepEqual([sdd.verdict, sdd.models, sdd.runs.length], ['pass', ['claude-sonnet-5-6'], 1]);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.5);
    assert.deepEqual(new Ledger(repo.root).status().open, []);
    // Plugins are copied without evals, so an agent cannot read the checks.
    assert.ok(claude.calls().every((call) => call.args.filter((arg, i) => call.args[i - 1] === '--plugin-dir').every((dir) => !dir.startsWith(repo.root) && !existsSync(dir))));

    // No commit in between. Only the changed plugin and what loads it runs again.
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'results');
    repo.append('plugins/sdd-engineering/README.md', 'more\n');
    repo.commitAll();
    assert.equal(await run('suite', '--label', 'two'), 0);
    const second = record(repo, 'two');
    assert.deepEqual(second.cases.map((entry) => entry.id), ['sdd-case']);
    assert.deepEqual(second.carriedOver, [{ id: 'research-case', record: `${today()}-one` }]);
    assert.equal(claude.calls().length, 3);
    assert.ok(lines.some((line) => /carried over/.test(line)));
  });

  test('U6.2: two batches one after the other without a commit', async (t) => {
    const { repo, run } = setup(t);
    assert.equal(await run('case', 'sdd-case', '--label', 'one'), 0);
    assert.equal(await run('case', 'research-case', '--label', 'two'), 0);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.5);
  });

  test('a failed case gives exit code 1 and stays in the record', async (t) => {
    const { repo, run } = setup(t, FAILS);
    assert.equal(await run('case', 'sdd-case', '--label', 'bad'), 1);
    assert.equal(record(repo, 'bad').cases[0].verdict, 'fail');
    await assert.rejects(run('case', 'sdd-case', '--label', 'bad'), /never overwritten/);
  });

  test('one failed run of several fails the case', async (t) => {
    const { repo, run } = setup(t, `({ n, cwd, plugins, Stream, write }) => { if (n !== 2) write(cwd + '/out.txt', 'x'); return new Stream({ cwd, plugins }).result(0.1).text; }`);
    assert.equal(await run('case', 'sdd-case', '--label', 'three', '--runs', '3'), 1);
    assert.deepEqual(record(repo, 'three').cases[0].runs.map((entry) => entry.verdict), ['pass', 'fail', 'pass']);
  });

  test('budget: exit code 3 and no start when the limit does not fit', async (t) => {
    const { repo, claude, run } = setup(t);
    repo.setSpent(38.8);
    assert.equal(await run('suite', '--label', 'late'), 3);
    assert.equal(claude.calls().length, 1);
    const late = record(repo, 'late');
    assert.equal(late.partial, true);
    assert.deepEqual(late.cases.map((entry) => entry.verdict), ['pass', 'not-run']);
  });

  test('U6.3: the next turn gets the rest of the limit and the same session', async (t) => {
    const { repo, claude, run } = setup(t, `({ n, cwd, plugins, Stream, write }) => { write(cwd + '/out.txt', 'x'); return new Stream({ cwd, plugins }).result(9).result(n === 1 ? 0.3 : 0.45).text; }`);
    repo.addCase('sdd-engineering', 'sdd-case', { turns: [{ promptFile: 'turn-1.md' }, { promptFile: 'turn-2.md', allowedTools: ['Bash(git commit *)'] }] });
    repo.commitAll();
    assert.equal(await run('case', 'sdd-case', '--label', 'turns'), 0);
    const [first, second] = claude.calls().map((call) => call.args);
    assert.deepEqual([option(first, '--max-budget-usd'), option(second, '--max-budget-usd')], ['1', '0.7']);
    assert.ok(!first.includes('--resume') && option(second, '--resume') === 'session-1');
    assert.ok(!first.includes('Bash(git commit *)') && second.includes('Bash(git commit *)'));
    assert.equal(record(repo, 'turns').costUsd, 0.45);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.45);
  });

  test('a service failure is not a verdict; its own spending limit is a failed run', async (t) => {
    const { repo, run } = setup(t, `({ n, cwd, plugins, Stream }) => ({ exitCode: 1, text: new Stream({ cwd, plugins }).result(0.2, n === 1 ? { subtype: 'error_during_execution', status: 529 } : { subtype: 'error_max_budget_usd' }).text })`);
    assert.equal(await run('case', 'sdd-case', '--label', 'service'), 1);
    assert.deepEqual([record(repo, 'service').cases[0].verdict, record(repo, 'service').partial], ['unfinished', true]);
    assert.equal(await run('case', 'sdd-case', '--label', 'limit'), 1);
    assert.equal(record(repo, 'limit').cases[0].verdict, 'fail');
  });

  test('a run without a result keeps its reservation', async (t) => {
    const { repo, run } = setup(t, `({ cwd, plugins, Stream }) => new Stream({ cwd, plugins }).text`);
    assert.equal(await run('case', 'sdd-case', '--label', 'cut'), 1);
    assert.equal(new Ledger(repo.root).status().openUsd, 1);
    const { id } = new Ledger(repo.root).status().open[0];
    assert.equal(await run('spend', '--settle', id, '--cost', '0.4'), 0);
    assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.4);
  });

  test('a wrong setup stops the batch: other version, model or plugins', async (t) => {
    for (const [change, reason] of [[`version: '9.9.9'`, /9\.9\.9/], [`model: 'claude-other-1'`, /claude-other-1/], ['plugins: []', /was not loaded/], [`plugins: [...plugins, { name: 'mine', source: 'mine@x' }]`, /other plugins/]]) {
      const { repo, run } = setup(t, `({ cwd, plugins, Stream }) => new Stream({ cwd, plugins, ${change} }).result(0.1).text`);
      await assert.rejects(run('case', 'sdd-case', '--label', 'wrong'), reason);
      assert.equal(repo.json('docs/evals/spend.json').totalUsd, 0.1);
    }
  });

  test('a dirty tree, a wrong label and a too wide permission are refused before any start', async (t) => {
    const { repo, claude, run } = setup(t);
    await assert.rejects(run('suite', '--label', '../x'), /--label/);
    await assert.rejects(run('suite'), /--label/);
    repo.append('plugins/sdd-engineering/README.md', 'more\n');
    await assert.rejects(run('suite', '--label', 'dirty'), /commit these files first/);
    for (const tool of ['Bash', 'Bash(git *)', 'Bash(git push *)', 'Bash(gh pr create)']) {
      repo.addCase('sdd-engineering', 'sdd-case', { allowedTools: [tool] });
      await assert.rejects(run('suite', '--dry-run'), /too wide/, tool);
    }
    assert.equal(claude.calls().length, 0);
  });

  test('U6.6: records hold no home path, session text or account data', async (t) => {
    const planted = join(homedir(), 'private', 'notes.txt');
    const { repo, run } = setup(t, `({ cwd, plugins, Stream, write }) => {
      write(cwd + '/' + ${JSON.stringify(planted.slice(1))}, 'x');
      return new Stream({ cwd, plugins }).start('a:one').finish('a:one', 'SESSION TEXT').edit('x').result(0.1, { text: 'SESSION TEXT person@mail.example.com ${planted}' }).text; }`);
    repo.addCase('sdd-engineering', 'sdd-case', { checks: [
      { id: 'files', type: 'files_changed', none: true }, { id: 'reply', type: 'reply_matches', all: ['never'] }, { id: 'report', type: 'reply_matches', agent: 'a:one', all: ['never'] },
    ] });
    repo.commitAll();
    assert.equal(await run('case', 'sdd-case', '--label', 'private'), 1);
    const text = repo.read(`docs/evals/records/${today()}-private.json`) + repo.read('docs/evals/spend.json');
    assert.ok(!text.includes(homedir().split('/').at(-1)), 'home folder name');
    assert.doesNotMatch(text, /SESSION TEXT|person@|session-1|\/Users\/|\/home\//);
  });

  test('--plugins loads another version and records its hashes', async (t) => {
    const { repo, claude, run } = setup(t);
    const old = join(repo.root, '..', `old-${process.pid}`);
    t.after(() => rmSync(old, { recursive: true, force: true }));
    repo.git('worktree', 'add', '-q', '--detach', old);
    assert.equal(await run('case', 'sdd-case', '--label', 'same'), 0);
    repo.append('plugins/sdd-engineering/README.md', 'new version\n');
    repo.commitAll();
    assert.equal(await run('case', 'sdd-case', '--label', 'old', '--plugins', join(old, 'plugins')), 0);
    assert.deepEqual(record(repo, 'old').plugins, record(repo, 'same').plugins);
    assert.equal(record(repo, 'old').cases[0].caseHash, record(repo, 'same').cases[0].caseHash);
    assert.equal(claude.calls().length, 2);
  });
});

test('E4: a stored run that timed out is a failed run of unknown cost', async (t) => {
  const { repo, run } = setup(t);
  assert.equal(await run('case', 'sdd-case', '--label', 'one'), 0);
  const at = `.eval-runs/${today()}-one/sdd-case-1`;
  const item = { ...repo.json('plugins/sdd-engineering/evals/sdd-case/case.json'), dir: repo.root };
  for (const [change, expected] of [[{}, ['pass', 0.25]], [{ timedOut: true }, ['fail', null]], [{ exitCode: null }, ['fail', null]]]) {
    const meta = repo.json(`${at}/meta.json`);
    repo.writeJson(`${at}/meta.json`, { ...meta, turns: [{ ...meta.turns[0], ...change }] });
    const { verdict, costUsd } = gradeRun(join(repo.root, at), item).result;
    assert.deepEqual([verdict, costUsd], expected);
    repo.writeJson(`${at}/meta.json`, meta);
  }
});

test('E3: files that Claude Code keeps in an installed plugin are not content', (t) => {
  const { repo } = setup(t);
  const dir = join(repo.root, '.eval-runs/installed');
  repo.write('.eval-runs/installed/README.md', 'x');
  const hash = contentHash(dir);
  repo.write('.eval-runs/installed/.in_use/43313', '1');
  repo.write('.eval-runs/installed/.orphaned_at', '1');
  assert.equal(contentHash(dir), hash);
  repo.write('.eval-runs/installed/more.md', 'x');
  assert.notEqual(contentHash(dir), hash);
});

describe('regrade', () => {
  test('uses the stored run after a change of the grading code, and refuses a changed case', async (t) => {
    const { repo, claude, run } = setup(t);
    await run('case', 'sdd-case', '--label', 'one');
    repo.append('scripts/evals/lib/checks.mjs', '\n// changed\n');
    assert.equal(await run('regrade', `${today()}-one`, '--label', 'two'), 0);
    assert.notEqual(record(repo, 'two').cases[0].caseHash, record(repo, 'one').cases[0].caseHash);
    assert.equal(record(repo, 'two').regradeOf, `${today()}-one`);
    // An old result must not come back over a newer one.
    await assert.rejects(run('regrade', `${today()}-one`, '--label', 'three'), /no newest result/);
    repo.write('scripts/evals/fixtures/tiny/new.md', 'x');
    await assert.rejects(run('regrade', `${today()}-two`, '--label', 'four'), /must run again/);
    assert.equal(claude.calls().length, 1);
  });
});

describe('U6.5: check-release', () => {
  const release = (repo, name) => {
    const lines = [];
    repo.commitAll();
    return { code: checkRelease(name, { root: repo.root, log: (line) => lines.push(line) }), text: lines.join('\n') };
  };
  const setEval = (repo, names, label) => {
    for (const name of names) repo.editJson(`plugins/${name}/catalog.json`, (catalog) => (catalog.lastEval = { date: today(), pluginVersion: '1.0.0', record: `docs/evals/records/${today()}-${label}.json` }));
  };
  const ALL = ['architecture-review', 'engineering-paved-path', 'research-tools', 'sdd-engineering'];
  const passed = async (t) => {
    const all = setup(t);
    assert.equal(await all.run('suite', '--label', 'rc1'), 0);
    setEval(all.repo, ALL, 'rc1');
    return all;
  };

  test('passes on the same content, also for a plugin that is only a dependency', async (t) => {
    const { repo } = await passed(t);
    for (const name of ALL) assert.deepEqual(release(repo, name).code, 0, name);
    assert.match(release(repo, 'engineering-paved-path').text, /sdd-case/);
    assert.match(release(repo, 'research-tools').text, /research-case, sdd-case/);
  });

  test('a changed dependency refuses the plugins that load it and no other', async (t) => {
    const { repo } = await passed(t);
    repo.append('plugins/architecture-review/README.md', 'more\n');
    assert.match(release(repo, 'sdd-engineering').text, /sdd-case: the content of architecture-review changed/);
    assert.equal(release(repo, 'architecture-review').code, 1);
    // research-tools does not load it: neither its own case nor sdd-case has other content of research-tools.
    assert.equal(release(repo, 'research-tools').code, 0);
  });

  test('a changed case, fixture or check refuses', async (t) => {
    for (const change of [
      (repo) => repo.append('plugins/sdd-engineering/evals/sdd-case/turn-1.md', 'more\n'),
      (repo) => repo.write('scripts/evals/fixtures/tiny/more.md', 'x'),
      (repo) => repo.append('scripts/evals/lib/checks.mjs', '\n// changed\n'),
      (repo) => repo.append('scripts/evals/lib/grade.mjs', '\n// changed\n'),
      (repo) => repo.append('scripts/evals/lib/tree.mjs', '\n// changed\n'),
    ]) {
      const { repo } = await passed(t);
      change(repo);
      assert.match(release(repo, 'sdd-engineering').text, /sdd-case: the case, its fixture or the grading code changed/);
    }
  });

  test('a case that does not load the plugin does not matter; a missing one that does refuses', async (t) => {
    const { repo } = await passed(t);
    repo.addCase('research-tools', 'new-case');
    assert.equal(release(repo, 'architecture-review').code, 0);
    assert.match(release(repo, 'research-tools').text, /new-case: no recorded result/);
  });

  test('a failed, unfinished or newer failed result refuses', async (t) => {
    const { repo, run } = await passed(t);
    const file = `docs/evals/records/${today()}-rc1.json`;
    for (const verdict of ['fail', 'unfinished']) {
      repo.editJson(file, (value) => (value.cases.find((entry) => entry.id === 'sdd-case').verdict = verdict));
      assert.match(release(repo, 'sdd-engineering').text, new RegExp(`sdd-case: the newest result .* is ${verdict}`));
    }
    repo.editJson(file, (value) => (value.cases.find((entry) => entry.id === 'sdd-case').verdict = 'pass'));
    assert.equal(release(repo, 'sdd-engineering').code, 0);
    fakeClaude(repo, FAILS);
    assert.equal(await run('case', 'sdd-case', '--label', 'rc2'), 1);
    setEval(repo, ALL, 'rc2');
    assert.match(release(repo, 'sdd-engineering').text, /rc2\) is fail/);
  });

  test('lastEval must name the newest record; an uncommitted file stops the check', async (t) => {
    const { repo } = await passed(t);
    repo.editJson('plugins/sdd-engineering/catalog.json', (catalog) => (catalog.lastEval = null));
    assert.match(release(repo, 'sdd-engineering').text, /lastEval must be/);
    repo.write('docs/evals/x.json', '{}');
    assert.throws(() => checkRelease('sdd-engineering', { root: repo.root, log() {} }), /commit these files first/);
  });

  test('a case for a later version is not required yet', async (t) => {
    const { repo } = await passed(t);
    repo.addCase('sdd-engineering', 'later', { since: '1.1.0' });
    assert.equal(release(repo, 'sdd-engineering').code, 0);
  });
});

test('no stored run or record is left behind by a dry run', async (t) => {
  const { repo, run } = setup(t);
  assert.equal(await run('suite', '--dry-run'), 0);
  assert.ok(!existsSync(join(repo.root, '.eval-runs')) && !readdirSync(join(repo.root, 'docs/evals')).includes('records'));
});

test('Ctrl-C ends the model process, writes the record, and keeps the reservation of the cut run', async (t) => {
  const { repo, claude } = setup(t, `async ({ cwd, plugins, n, Stream, write }) => {
    write(cwd + '/out.txt', 'x');
    if (n === 1) return new Stream({ cwd, plugins }).result(0.25).text;
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }`);
  // The copy of the runner in the test repository works on that repository, and the fake is the first claude on PATH.
  const child = spawn(process.execPath, [join(repo.root, 'scripts/evals/run.mjs'), 'suite', '--label', 'stop'], {
    env: { ...process.env, PATH: `${dirname(claude.file)}:/usr/bin:/bin` }, stdio: 'ignore',
  });
  while (claude.calls().length < 2) await new Promise((resolve) => setTimeout(resolve, 50));
  child.kill('SIGINT');
  const [code] = await once(child, 'close');
  assert.equal(code, 1);
  const stopped = record(repo, 'stop');
  assert.deepEqual(stopped.cases.map((entry) => entry.verdict), ['pass', 'unfinished']);
  assert.equal(stopped.cases[1].runs[0].excludedReason, 'the runner was stopped');
  const status = new Ledger(repo.root).status();
  assert.deepEqual([status.spentUsd, status.openUsd], [0.25, 1]);
});
