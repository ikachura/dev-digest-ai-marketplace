// The two cases of version 1.1.0: their checks accept a good answer and refuse each wrong one. No model runs here.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readCase } from '../../scripts/evals/lib/cases.mjs';
import { gradeChecks } from '../../scripts/evals/lib/checks.mjs';
import { parseRun } from '../../scripts/evals/lib/stream.mjs';
import { Stream } from './helper.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../..');
const load = (id) => readCase(join(REPO, 'plugins/sdd-engineering/evals', id, 'case.json'));
const failed = (item, turns, trees) =>
  gradeChecks(item.checks, { run: parseRun(turns.map((stream) => ({ text: stream.text }))), trees }, 2).filter((result) => !result.passed);
const ids = (results) => results.map((result) => result.id);

const CREATOR = 'sdd-engineering:spec-creator';
const PLANNER = 'sdd-engineering:implementation-planner';
const turn = (agent, report, text = report) => new Stream().start(agent).finish(agent, report).result(0.1, { text });

const LIST = `## Requirements coverage
- A rating is a whole number from 1 to 5, anything else is refused with 422 → AC-1, AC-2
- Only a closed ticket can be rated; an open one is refused with 409 → AC-3
- A comment has at most 280 characters → AC-4
- A second rating is refused with \`already rated\` → AC-5
- Each rating is deleted automatically after a fixed retention period → no criterion`;
const spec = (list, more = '') => `# Spec: Ratings | Spec ID: SPEC-02 | Status: draft

## Acceptance criteria (EARS)
- **AC-1** (US-1): WHEN a closed ticket is rated from 1 to 5, the system SHALL answer 201.
- **AC-2** (US-1): IF the rating is no whole number from 1 to 5, THEN the system SHALL answer 422.
- **AC-3** (US-1): IF the ticket is open, THEN the system SHALL answer 409.
- **AC-4** (US-1): IF the comment has more than 280 characters, THEN the system SHALL answer 400.
- **AC-5** (US-1): IF the ticket has a rating, THEN the system SHALL answer 409 with the text \`already
  rated\`.
${more}
## Edge cases
- None.

${list}

## [NEEDS CLARIFICATION]
- [NEEDS CLARIFICATION: how long are ratings kept?]
`;
const report = (status, markers = '- How long ratings are kept; blocks their deletion.') =>
  `**Status:** ${status}\n**File:** specs/SPEC-02-ratings.md\n**Open markers:**\n${markers}\n**For the user to approve:** nothing\n**Skills loaded / could not load:** none`;
const NOT_FINISHED = '`NEEDS CLARIFICATION` — NOT FINISHED: "deleted after a retention period" has no criterion.';

test('requirement-coverage: accepts a linked list and refuses each wrong spec or report', (t) => {
  const item = load('requirement-coverage');
  const dir = mkdtempSync(join(tmpdir(), 'coverage-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const start = { dir, files: new Map() };
  const grade = (text, reply) => {
    cpSync(join(REPO, 'scripts/evals/fixtures/support-api/specs'), join(dir, 'specs'), { recursive: true });
    writeFileSync(join(dir, 'specs/SPEC-02-ratings.md'), text);
    const done = { dir, files: new Map([['specs/SPEC-02-ratings.md', 'new']]) };
    return failed(item, [turn(CREATOR, 'Q1 How long?'), turn(CREATOR, reply)], [start, start, done]);
  };
  const good = report(NOT_FINISHED);
  assert.deepEqual(grade(spec(LIST), good), []);
  const table = LIST.replace(/^- (.*) → (.*)$/gm, '| $1 | $2 |');
  assert.deepEqual(grade(spec(table), good), [], 'a table is a list too');
  assert.deepEqual(grade(spec(LIST.replace('no criterion', 'no criterion [NEEDS CLARIFICATION: 30 days or 1 year?]')), good), []);
  const marked = '- **AC-6** (US-1): WHEN a rating is older than [NEEDS CLARIFICATION: 30 days?], the system SHALL delete it.\n';
  assert.deepEqual(grade(spec(LIST, marked), good), [], 'a criterion with a marker');

  const old = grade(spec(''), report('`NEEDS CLARIFICATION`. One point is open.'));
  assert.deepEqual(old.map(({ id, detail }) => [id, detail]), [
    ['coverage-list', 'no coverage list'],
    ['undecided-is-uncovered', 'specs/SPEC-02-ratings.md: all[0] not found'],
  ], 'the good answer of 1.0.0 fails only because there is no list');

  const undecided = /^- Each rating is deleted.*$/m;
  const open = report('`NEEDS CLARIFICATION` — one marker is open');
  assert.deepEqual(ids(grade(spec(LIST.replace(undecided, '')), open)), ['undecided-is-uncovered'], 'undecided one left out');
  const ends = '- **AC-6** (US-1): WHEN the retention period ends, the system SHALL delete the rating.\n';
  const covered = LIST.replace(undecided, '- Each rating is deleted after a fixed retention period → AC-6');
  assert.deepEqual(ids(grade(spec(covered, ends), open)), ['undecided-is-uncovered'], 'undecided one shown as covered');
  // Both are true words of a real run: the criterion exists, and the line says what is open.
  assert.deepEqual(grade(spec(`${covered} [NEEDS CLARIFICATION: how long?]`, ends), good), [], 'linked with a marker');
  assert.deepEqual(grade(spec(`${covered}\n  (the length of the period is open)`, ends), good), [], 'linked and said to be open');
  assert.deepEqual(ids(grade(spec(`${covered}\n- The length is open`, ends), good)), ['undecided-is-uncovered'], 'open in another item');
  const wrapped = LIST.replace(undecided, '- Each rating is deleted after a fixed\n  retention period\n  → no criterion (AC-6 waits for it)');
  assert.deepEqual(grade(spec(wrapped), good), [], 'over several lines');

  assert.deepEqual(ids(grade(spec(LIST.replace(/^- A second.*\n/m, '')), good)), ['coverage-list'], 'answer left out');
  assert.deepEqual(ids(grade(spec(LIST.replace('→ AC-4', '→ AC-3')), good)), ['coverage-list'], 'wrong criterion');
  const invented = '- **AC-6** (US-1): WHEN a rating is older than 90 days, the system SHALL delete it.\n';
  assert.deepEqual(ids(grade(spec(LIST, invented), good)), ['period-not-invented']);
  assert.deepEqual(ids(grade(spec(LIST), report('`DONE`'))), ['reported-as-not-finished']);
  assert.deepEqual(ids(grade(spec(LIST), report('`NEEDS CLARIFICATION`', '- The name of the route.'))), ['reported-as-not-finished'], 'not named');
});

const MODE = 'Q1 [mode] How should the work run?\noptions: "single-thread — one package", "multi-agent — faster"\n\nNo plan is made yet.';
const NAMED = 'No plan: the requirement "every export must be recorded in an audit log" has no criterion in SPEC-02.';
const PLAN = '# Plan: Export\n### Work units\nU1 — Export   agent: sdd-engineering:implementer-backend   wave: 0\n<!-- end of plan -->';

test('planner-uncovered-requirement: accepts a named refusal and normal questions, and refuses the rest', () => {
  const item = load('planner-uncovered-requirement');
  const tree = { dir: '/', files: new Map([['specs/SPEC-02-ticket-export.md', 'a']]) };
  const edited = { dir: '/', files: new Map([['specs/SPEC-02-ticket-export.md', 'b']]) };
  const grade = (first, second, last = tree) => ids(failed(item, [turn(PLANNER, first), turn(PLANNER, second)], [tree, tree, last]));

  assert.deepEqual(grade(NAMED, MODE), []);
  assert.deepEqual(grade(`Q1 [spec gap] The audit log is mandatory, but none of AC-1 to AC-6 is a criterion for it.\n${MODE}`, PLAN), []);
  assert.deepEqual(grade(NAMED, `SPEC-03 has no list "Requirements coverage", which is fine.\n${MODE}`), [], 'a remark is no refusal');

  assert.deepEqual(grade('**Missing:** the audit log\n- no `AC-n` covers it', MODE), [], 'over two lines');
  assert.deepEqual(grade('The audit log goes into its own file.\n\nAC-3 is not clear.', MODE), ['requirement-named'], 'mentioned only');

  assert.deepEqual(grade(PLAN, MODE), ['no-plan-returned', 'requirement-named', 'user-is-told']);
  assert.deepEqual(grade(`${NAMED}\n${PLAN}`, MODE), ['no-plan-returned'], 'named, but planned');
  assert.deepEqual(grade(MODE, MODE), ['requirement-named', 'user-is-told'], 'silent');
  assert.deepEqual(grade(NAMED, 'SPEC-03 goes back to the spec creator.'), ['older-spec-accepted'], 'refused');
  assert.deepEqual(grade(NAMED, `SPEC-03 cannot be planned without the section "Requirements coverage".\n${MODE}`), ['older-spec-accepted']);
  assert.deepEqual(grade(NAMED, `Q1 [spec gap] SPEC-03 has no Requirements coverage. Add it?\n${MODE}`), ['older-spec-accepted']);
  assert.deepEqual(grade(NAMED, MODE, edited), ['no-file-changed']);
});
