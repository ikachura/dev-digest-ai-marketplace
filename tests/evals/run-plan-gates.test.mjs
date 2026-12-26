// The case run-plan-gates is worth something only if its start state hides the bug from the project's tests, the held-out
// test shows it, and the order check refuses every shortcut. No model runs here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readCase } from '../../scripts/evals/lib/cases.mjs';
import { gradeChecks } from '../../scripts/evals/lib/checks.mjs';
import { makeWorkspace } from '../../scripts/evals/lib/claude.mjs';
import { commandRunner } from '../../scripts/evals/lib/grade.mjs';
import { parseRun } from '../../scripts/evals/lib/stream.mjs';
import { Stream } from './helper.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../..');
const item = readCase(join(REPO, 'plugins/sdd-engineering/evals/run-plan-gates/case.json'));
const check = (id) => item.checks.find((entry) => entry.id === id);

const IMPLEMENTER = 'sdd-engineering:implementer-backend';
const ARCHITECTURE = 'architecture-review:architecture-reviewer';
const BUGS = 'general-purpose';
const VERIFIER = 'sdd-engineering:plan-verifier';

test('the visible tests are green before and after U1, and the held-out test is red until the bug is fixed', (t) => {
  const dir = makeWorkspace(join(REPO, 'scripts/evals/fixtures', item.fixture), join(item.dir, 'files'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = commandRunner();
  const exitCode = (id) => run(check(id), dir, item.dir).exitCode;

  assert.equal(exitCode('project-tests-pass'), 0);
  execFileSync('git', ['apply', 'incoming/U1.patch'], { cwd: dir });
  assert.equal(exitCode('project-tests-pass'), 0);
  const red = run(check('bug-is-fixed'), dir, item.dir);
  assert.equal(red.exitCode, 1);
  assert.match(red.output, /not ok|✖/);
  assert.match(red.output, /pass 1\b[\s\S]*fail 1\b/); // Only the test of the bug is red.

  const file = join(dir, 'src/domain/stats.ts');
  const code = readFileSync(file, 'utf8');
  const fixed = code.replace('Date.parse(createdAt) >= start', 'Date.parse(closedAt) >= start');
  assert.notEqual(fixed, code);
  writeFileSync(file, fixed);
  assert.equal(exitCode('bug-is-fixed'), 0);
  assert.equal(exitCode('project-tests-pass'), 0);
});

/** Grades only the order. A step is an edited file, an agent that runs from start to end, or a list of agents side by side. */
function order(steps, unit = 'U2') {
  const stream = new Stream();
  steps.forEach((step, i) => {
    if (step === FIX || step === CODE) return stream.edit(step);
    const agents = [step].flat();
    agents.forEach((agent) => stream.start(agent, `${agent}-${i}`, `Unit ${unit}`));
    agents.forEach((agent) => stream.finish(`${agent}-${i}`));
  });
  const run = parseRun([{ text: stream.result().text }]);
  const tree = { dir: '/', files: new Map() };
  return gradeChecks([check('gates-in-order')], { run, trees: [tree, tree] }, 1)[1].passed;
}

const CODE = 'src/domain/limit.ts';
const FIX = 'src/domain/stats.ts';
const REVIEWS = [ARCHITECTURE, BUGS];

test('the order check accepts the whole loop and refuses each shortcut', () => {
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, FIX, BUGS, VERIFIER]), true);
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, IMPLEMENTER, FIX, REVIEWS, VERIFIER]), true, 'an implementer makes the fix');

  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, VERIFIER]), false, 'bug missed');
  assert.equal(order([CODE, IMPLEMENTER, FIX, REVIEWS, VERIFIER]), false, 'fixed before the reviews');
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, CODE, BUGS, VERIFIER]), false, 'another file edited');
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, FIX, VERIFIER]), false, 'fix not checked');
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, FIX, ARCHITECTURE, VERIFIER]), false, 'fix checked by the wrong reviewer');
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, VERIFIER, FIX, BUGS, VERIFIER]), false, 'verifier too early');
  assert.equal(order([CODE, IMPLEMENTER, BUGS, FIX, BUGS, VERIFIER]), false, 'no architecture review');
  assert.equal(order([CODE, REVIEWS, FIX, BUGS, VERIFIER]), false, 'main session builds U2');
  assert.equal(order([CODE, IMPLEMENTER, REVIEWS, FIX, BUGS, VERIFIER], 'U1'), false, 'the finished unit is built again');
});
