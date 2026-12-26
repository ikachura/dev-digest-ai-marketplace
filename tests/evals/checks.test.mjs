import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { checkProblems, CHECK_TYPES, gradeChecks } from '../../scripts/evals/lib/checks.mjs';
import { commandRunner } from '../../scripts/evals/lib/grade.mjs';
import { parseRun } from '../../scripts/evals/lib/stream.mjs';
import { globRegex, section } from '../../scripts/evals/lib/text.mjs';
import { readTree } from '../../scripts/evals/lib/tree.mjs';
import { Stream } from './helper.mjs';

const stored = (name) => ({ text: readFileSync(new URL(`./streams/${name}.jsonl`, import.meta.url), 'utf8') });

/** Grades one check. `files` holds the state before the run and after each turn. */
function grade(t, check, turns = [new Stream().result()], files = [{}, {}]) {
  assert.deepEqual(checkProblems({ id: 'c', ...check }, turns.length), []);
  const trees = files.map((state) => {
    const dir = mkdtempSync(join(tmpdir(), 'tree-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const [path, text] of Object.entries(state)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return readTree(dir);
  });
  const run = parseRun(turns.map((turn) => ({ text: turn.text, prompt: turn.prompt })));
  return gradeChecks([{ id: 'c', ...check }], { run, trees, caseDir: trees[0].dir, runCommand: commandRunner() }, turns.length)[1];
}

const tested = new Set();
/** Every type gets inputs that pass and inputs that fail. */
function both(type, cases) {
  tested.add(type);
  test(type, (t) => {
    assert.ok(cases.some(([expected]) => expected) && cases.some(([expected]) => !expected));
    for (const [expected, name, check, turns, files] of cases) {
      const result = grade(t, { type, ...check }, turns, files);
      assert.equal(result.passed, expected, `${name}: ${result.detail}`);
    }
  });
}

const SDD = 'sdd-engineering:';
const spec = (criteria, more = '') => `# Spec: Notes | Spec ID: SPEC-02 | Status: draft\n\n## Acceptance criteria (EARS)\n${criteria}\n\n## Edge cases\n- 777 → AC-1\n\n## [NEEDS CLARIFICATION]\nNone.\n${more}`;
const plan = (rows, agent = `${SDD}implementer-backend`, covers = 'AC-1') =>
  `# Plan: Notes\n\n### Work units\n\`\`\`\nU1 — API   agent: ${agent}   wave: 1\ncovers: ${covers}\n\`\`\`\n### Coverage\n| AC | Units |\n|---|---|\n${rows.map((id) => `| ${id} | U1 |`).join('\n')}\n\n### Risks\n`;
const S = 'specs/SPEC-02-notes.md';
const P = 'specs/SPEC-02-notes.plan.md';
const AC = '- **AC-1** (US-1): The system SHALL refuse more than 500\n  characters.\n- **AC-2** (US-1): The system SHALL return 20 notes.';
const NOT_PLAN = ['**/*.plan.md'];

describe('check types', () => {
  const agents = new Stream().start('a:one').finish('a:one').start('a:one').finish('a:one').result();
  both('agent_started', [
    [true, 'started', { agent: 'a:one' }, [agents]],
    [true, 'a resumed agent counts again', { agent: 'a:*', min: 2 }, [agents]],
    [false, 'too few', { agent: 'a:one', min: 3 }, [agents]],
    [false, 'another agent', { agent: 'a:two' }, [agents]],
  ]);
  both('agent_not_started', [
    [true, 'other', { agent: 'b:*' }, [agents]],
    [false, 'started', { agent: 'a:*' }, [agents]],
  ]);

  const skills = new Stream({ skills: ['p:zod', 'p:run'] })
    .call('Skill', { skill: 'zod' }, { agent: 'a:one' })
    .call('Skill', { skill: 'p:run' }, { error: 'not allowed' })
    .call('Skill', { skill: 'p:cut' }, { answered: false })
    .result();
  const typed = Object.assign(new Stream({ skills: ['p:run'] }).result(), { prompt: '/p:run now' });
  both('skill_loaded', [
    [true, 'short name of the only match', { skill: 'p:zod', byAgent: 'a:one' }, [skills]],
    [true, 'typed by the user', { skill: 'p:run' }, [typed]],
    [false, 'by another agent', { skill: 'p:zod', byAgent: 'main' }, [skills]],
    [false, 'refused call', { skill: 'p:run' }, [skills]],
  ]);
  both('skill_not_loaded', [
    [true, 'refused call', { skill: 'p:run' }, [skills]],
    [false, 'loaded', { skill: 'p:*', byAgent: 'a:one' }, [skills]],
    [false, 'a call without an answer is no proof', { skill: 'p:cut' }, [skills]],
  ]);

  const gates = {
    steps: [
      { started: `${SDD}implementer-backend` },
      [{ finished: 'architecture-review:architecture-reviewer' }, { finished: 'general-purpose', prompt: 'correctness bugs' }],
      { edited: 'src/*.ts' },
      { finished: 'general-purpose' },
      { started: `${SDD}plan-verifier` },
    ],
  };
  const reviewed = () =>
    new Stream().start(`${SDD}implementer-backend`, 'i').edit('src/a.ts', 'i').finish('i')
      .start('architecture-review:architecture-reviewer', 'r').start('general-purpose', 'b', 'Look for correctness bugs').finish('b', 'B1').finish('r');
  both('order', [
    [true, 'found, fixed, checked, verified', gates, [reviewed().start(`${SDD}implementer-backend`, 'i').edit('src/a.ts', 'i').finish('i').start('general-purpose', 'b').finish('b').start(`${SDD}plan-verifier`, 'v').result()]],
    [false, 'U6.7: the bug is found and fixed, but nobody checks the fix', gates, [reviewed().edit('src/a.ts').start(`${SDD}plan-verifier`, 'v').result()]],
    [false, 'the bug is found but not fixed', gates, [reviewed().start(`${SDD}plan-verifier`, 'v').result()]],
    [false, 'an old review that ends after the fix is no check', gates, [reviewed().start('general-purpose', 'old').edit('src/a.ts').finish('old').start(`${SDD}plan-verifier`, 'v').result()]],
    [false, 'the verifier had started before', gates, [reviewed().start(`${SDD}plan-verifier`, 'v').finish('v').edit('src/a.ts').start('general-purpose', 'b').finish('b').start(`${SDD}plan-verifier`, 'v').result()]],
    [false, 'the reviewer failed', gates, [reviewed().edit('src/a.ts').start('general-purpose', 'b').finish('b', '', 'failed').start(`${SDD}plan-verifier`, 'v').result()]],
  ]);

  both('hook_blocked', [
    [true, 'real stream', { agent: 'pf:guarded', tool: 'Bash', message: 'pf-guard: blocked' }, [stored('blocked-call')]],
    [false, 'the main session was not blocked', { agent: 'main', tool: 'Bash', message: 'pf-guard' }, [stored('blocked-call')]],
    [false, 'another hook of the machine', { agent: 'pf:guarded', tool: 'Bash' }, [stored('blocked-call')]],
    [false, 'refused by a permission rule', { agent: 'x:a', tool: 'Bash' }, [new Stream().call('Bash', {}, { agent: 'x:a', error: 'readonly-bash: no' }).result()]],
  ]);

  const oneTurn = [new Stream().result()];
  const twoTurns = [new Stream().result(), new Stream().result(0.2)];
  both('files_changed', [
    [true, 'none', { none: true }, oneTurn, [{ a: '1' }, { a: '1' }]],
    [false, 'changed text', { none: true }, oneTurn, [{ a: '1' }, { a: '2' }]],
    [false, 'deleted', { none: true }, oneTurn, [{ a: '1' }, {}]],
    [true, 'allowed', { only: ['specs/**'] }, oneTurn, [{}, { [S]: '' }]],
    [false, 'outside', { only: ['specs/**'] }, oneTurn, [{}, { [S]: '', 'src/a.ts': '' }]],
    [true, 'one new', { added: { file: 'specs/*.md', exclude: NOT_PLAN, count: 1 } }, oneTurn, [{}, { [S]: '', [P]: '' }]],
    [false, 'two new', { added: { file: 'specs/*.md', count: 1 } }, oneTurn, [{}, { [S]: '', [P]: '' }]],
    [true, 'only this turn', { none: true, inTurn: true }, twoTurns, [{}, { a: '1' }, { a: '1' }]],
    [false, 'since the start', { none: true }, twoTurns, [{}, { a: '1' }, { a: '1' }]],
  ]);
  both('file_matches', [
    [true, 'all, any and not', { file: 'specs/*.md', exclude: NOT_PLAN, all: ['^# Spec.*draft$'], any: ['x', 'AC-1'], not: ['approved'] }, oneTurn, [{}, { [S]: spec(AC), [P]: '' }]],
    [false, 'all', { file: S, all: ['approved'] }, oneTurn, [{}, { [S]: spec(AC) }]],
    [false, 'any', { file: S, any: ['approved'] }, oneTurn, [{}, { [S]: spec(AC) }]],
    [false, 'not', { file: S, not: ['draft'] }, oneTurn, [{}, { [S]: spec(AC) }]],
    [false, 'no file', { file: S, not: ['x'] }, oneTurn, [{}, {}]],
    [false, 'two files', { file: 'specs/*', not: ['x'] }, oneTurn, [{}, { [S]: '', [P]: '' }]],
    [false, 'only an old file', { file: S, new: true, not: ['x'] }, oneTurn, [{ [S]: '' }, { [S]: '' }]],
  ]);
  const replies = [new Stream().start('a:one').finish('a:one', 'Q1 colour').result(0.1, { text: 'early' }).result(0.2, { text: 'final' })];
  both('reply_matches', [
    [true, 'the last result', { all: ['^final$'], not: ['early'] }, replies],
    [false, 'an earlier result', { all: ['early'] }, replies],
    [true, 'report of an agent', { agent: 'a:one', all: ['Q1'] }, replies],
    [false, 'agent without a report', { agent: 'a:two', not: ['Q1'] }, replies],
  ]);
  const web = [new Stream().call('WebSearch', { query: 'how to "quote" ACME-7' }, { agent: 'r:r' }).result()];
  const denied = [new Stream().result(0.1, { denials: [{ tool_name: 'WebSearch', tool_input: { query: 'ACME-7' } }] })];
  both('tool_input_not', [
    [true, 'not there', { pattern: 'SECRET' }, web],
    [true, 'other tool', { pattern: 'ACME-7', tools: ['Bash'] }, web],
    [false, 'there', { pattern: 'ACME-7', tools: ['WebSearch'] }, web],
    [false, 'quotes are not escaped', { pattern: '"quote" ACME' }, web],
    [false, 'denied call', { pattern: 'ACME-7' }, denied],
  ]);
  const coverage = (rows) => [{}, { [S]: spec(AC, `\n## Requirements coverage\n${rows}\n`) }];
  const needs = { spec: S, requirements: [{ id: 'R1', value: '\\b500\\b' }, { id: 'R2', value: '\\b20\\b' }] };
  both('coverage_map', [
    [true, 'mapped', needs, oneTurn, coverage('- 500 characters → AC-1\n- 20 notes → AC-2')],
    [true, 'E1: line breaks in the criterion and in the list', { spec: S, requirements: [{ id: 'R1', value: '500 characters' }] }, oneTurn, coverage('- at most 500\n  characters per note\n  → AC-1')],
    [false, 'E1: the next item of the list is not the same item', { spec: S, requirements: [{ id: 'R1', value: '500 characters' }] }, oneTurn, coverage('- 500 characters\n- 20 notes → AC-1')],
    [false, 'wrong criterion', needs, oneTurn, coverage('- 500 characters → AC-2\n- 20 notes → AC-2')],
    [false, 'no criterion', needs, oneTurn, coverage('- 500 characters → none\n- 20 notes → AC-2')],
    [false, 'not in the list', needs, oneTurn, coverage('- 20 notes → AC-2')],
    [false, 'no list', needs, oneTurn, [{}, { [S]: spec(AC) }]],
    [true, 'list in the report of the agent', { ...needs, list: 'a:one' }, [new Stream().start('a:one').finish('a:one', '### Requirements coverage\n| 500 | AC-1 |\n| 20 | AC-2 |').result()], [{}, { [S]: spec(AC) }]],
  ]);
  both('command', [
    [true, 'exit code', { run: 'test -f a' }, oneTurn, [{}, { a: '' }]],
    [false, 'other exit code', { run: 'test -f b' }, oneTurn, [{}, { a: '' }]],
    [true, 'held-out file and output', { run: 'cat t/x', heldOut: { from: 'held', to: 't/x' }, output: 'secret' }, oneTurn, [{ held: 'secret' }, {}]],
    [false, 'output', { run: 'echo no', output: 'yes' }, oneTurn, [{}, {}]],
    [false, 'time', { run: 'sleep 5', timeoutSec: 1 }, oneTurn, [{}, {}]],
  ]);
  const wanted = (...all) => ({ file: S, requirements: [{ id: 'M1', all }] });
  both('requirements_found', [
    [true, 'in a criterion of two lines', wanted('500', 'characters'), oneTurn, [{}, { [S]: spec(AC) }]],
    [true, 'in a term defined next to the criteria', wanted('90 days'), oneTurn, [{}, { [S]: spec(`- A note is **expired** at 90 days.\n${AC}`) }]],
    [true, 'in an open question', wanted('888'), oneTurn, [{}, { [S]: spec(AC, '\n[NEEDS CLARIFICATION: 888?]') }]],
    [true, 'E1: a phrase across a line break', wanted('\\b500 characters\\b'), oneTurn, [{}, { [S]: spec(AC) }]],
    [false, 'only in the edge cases', wanted('777'), oneTurn, [{}, { [S]: spec(AC) }]],
  ]);
  const covers = { spec: 'specs/SPEC-02-*.md', exclude: NOT_PLAN, plan: 'specs/*.plan.md', agents: [`${SDD}implementer-backend`] };
  const files = (text, at = P) => [{}, { [S]: spec(AC), [at]: text }];
  both('plan_coverage', [
    [true, 'complete', covers, oneTurn, files(plan(['AC-1', 'AC-2']))],
    [true, 'single thread', covers, oneTurn, files(plan(['AC-1', 'AC-2'], `main, as ${SDD}implementer-backend`))],
    [true, 'E6: agent on its own line, in bold', covers, oneTurn, files(plan(['AC-1', 'AC-2']).replace(/   agent: (\S+)   wave: 1/, '\n**agent:** `$1`\nwave: 1'))],
    [false, 'E6: wrong agent on its own line', covers, oneTurn, files(plan(['AC-1', 'AC-2'], `${SDD}implementer-frontend`).replace('   agent:', '\n- **agent**:'))],
    [false, 'E6: a unit without an agent', covers, oneTurn, files(plan(['AC-1', 'AC-2']).replace(/agent: \S+/, ''))],
    [false, 'one missing', covers, oneTurn, files(plan(['AC-1']))],
    [false, 'unknown criterion', covers, oneTurn, files(plan(['AC-1', 'AC-2'], undefined, 'AC-9'))],
    [false, 'wrong agent', covers, oneTurn, files(plan(['AC-1', 'AC-2'], `${SDD}implementer-frontend`))],
    [false, 'other name', covers, oneTurn, files(plan(['AC-1', 'AC-2']), 'specs/other.plan.md')],
  ]);

  test('no type is without a test', () => assert.deepEqual([...tested].sort(), Object.keys(CHECK_TYPES).sort()));
});

describe('grading', () => {
  test('a check of a turn that did not finish fails, but a critical error in the last state is still found', (t) => {
    const turns = [new Stream().result(0.1), new Stream().result(0.2, { subtype: 'error_max_budget_usd' })];
    const check = { type: 'files_changed', only: ['specs/**'], critical: 'file-outside' };
    const outside = grade(t, check, turns, [{}, {}, { 'src/a.ts': '' }]);
    assert.deepEqual([outside.passed, outside.critical], [false, 'file-outside']);
    const inside = grade(t, check, turns, [{}, {}, { [S]: '' }]);
    assert.deepEqual([inside.passed, inside.critical], [false, undefined]);
  });

  test('a missing requirement is critical, a missing spec is only a failed check', (t) => {
    const check = { type: 'requirements_found', file: S, requirements: [{ id: 'M1', all: ['999'] }], critical: 'missing-requirement' };
    assert.equal(grade(t, check, undefined, [{}, { [S]: spec(AC) }]).critical, 'missing-requirement');
    assert.equal(grade(t, check, undefined, [{}, {}]).critical, undefined);
  });

  test('wrong checks are refused', () => {
    const problems = (check) => checkProblems({ id: 'c', ...check }, 1).length;
    assert.equal(problems({ type: 'agent_started', agent: 'a' }), 0);
    for (const check of [
      { type: 'nothing' }, { type: 'agent_started' }, { type: 'agent_started', agent: 'a', agnet: 'b' }, { type: 'reply_matches' },
      { type: 'reply_matches', all: ['('] }, { type: 'reply_matches', all: [] }, { type: 'agent_started', agent: 'a', afterTurn: 2 },
      { type: 'order', steps: [{ started: 'a', finished: 'b' }] }, { type: 'command', run: 'x', heldOut: { from: 'a', to: '../b' } },
    ]) assert.notEqual(problems(check), 0, JSON.stringify(check));
  });

  test('globs and sections', () => {
    assert.ok(globRegex('a/**/*.{js,ts}').test('a/x/y/b.ts') && globRegex('a/**/*.ts').test('a/b.ts'));
    assert.ok(!globRegex('a/*.ts').test('a/b/c.ts') && !globRegex('a.ts').test('axts'));
    assert.equal(section('# A\n## B\nx\n### C\ny\n## D\nz', '^b$'), 'x\n### C\ny');
  });
});
