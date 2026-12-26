// The automatic checks of a run. No model is asked. This file is grading code (see gradingHash in cases.mjs).
//
// context: { run, trees: [{ dir, files: Map(path → hash) }], caseDir, runCommand }
//   run    result of parseRun; trees[0] is the starting state, trees[n] the state after turn n
// A result is { passed, detail }. A detail names files, agents and IDs only, never text of the session.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { replacedTurns } from './stream.mjs';
import { containsPhrase, criteria, globRegex, idsIn, listItems, matchesAny, planUnits, regex, section } from './text.mjs';

const string = (value) => typeof value === 'string' && value !== '';
const strings = (value) => Array.isArray(value) && value.length > 0 && value.every(string);
const isRegex = (value) => {
  try {
    return string(value) && !!regex(value);
  } catch {
    return false;
  }
};
const isGlob = (value) => {
  try {
    return string(value) && !!globRegex(value);
  } catch {
    return false;
  }
};
const all = (test) => (value) => Array.isArray(value) && value.length > 0 && value.every(test);
const isTrue = (value) => value === true;
const count = (value) => Number.isInteger(value) && value >= 0;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value, keys) => record(value) && Object.keys(value).every((key) => keys.includes(key));

const isStep = (step) =>
  onlyKeys(step, ['started', 'finished', 'edited', 'prompt', 'by']) &&
  ['started', 'finished', 'edited'].filter((key) => key in step).length === 1 &&
  [step.started ?? step.finished ?? step.edited].every(isGlob) &&
  (!('prompt' in step) || (isRegex(step.prompt) && !('edited' in step))) &&
  (!('by' in step) || (isGlob(step.by) && 'edited' in step));
const isValue = (item) => onlyKeys(item, ['id', 'value']) && string(item.id) && isRegex(item.value);
const isRequirement = (item) => onlyKeys(item, ['id', 'all']) && string(item.id) && all(isRegex)(item.all);
const isHeldOut = (item) =>
  onlyKeys(item, ['from', 'to']) && [item.from, item.to].every((path) => string(path) && !path.startsWith('/') && !path.split('/').includes('..'));

const TEXT = { all: all(isRegex), any: all(isRegex), not: all(isRegex) };
const FILE = { file: isGlob, exclude: all(isGlob), new: isTrue };

/** Parameters of every type: [required, optional]. An unknown or wrong parameter makes the case invalid. */
export const CHECK_TYPES = {
  agent_started: [{ agent: isGlob }, { min: (value) => count(value) && value > 0 }],
  agent_not_started: [{ agent: isGlob }, {}],
  skill_loaded: [{ skill: isGlob }, { byAgent: isGlob }],
  skill_not_loaded: [{ skill: isGlob }, { byAgent: isGlob }],
  order: [{ steps: (steps) => Array.isArray(steps) && steps.length > 0 && steps.every((step) => (Array.isArray(step) ? all(isStep)(step) : isStep(step))) }, {}],
  hook_blocked: [{ agent: isGlob, tool: string }, { message: isRegex }],
  files_changed: [{}, { none: isTrue, only: all(isGlob), added: (value) => onlyKeys(value, ['file', 'exclude', 'count']) && isGlob(value.file) && count(value.count) && (!('exclude' in value) || all(isGlob)(value.exclude)) }],
  file_matches: [{ file: isGlob }, { ...FILE, ...TEXT }],
  reply_matches: [{}, { agent: isGlob, ...TEXT }],
  tool_input_not: [{ pattern: isRegex }, { tools: strings, agent: isGlob }],
  coverage_map: [{ spec: isGlob, requirements: all(isValue) }, { exclude: all(isGlob), new: isTrue, list: string, section: isRegex }],
  command: [{ run: string }, { heldOut: isHeldOut, exitCode: count, output: isRegex, timeoutSec: (value) => count(value) && value > 0 && value <= 600 }],
  requirements_found: [{ file: isGlob, requirements: all(isRequirement) }, FILE],
  plan_coverage: [{ spec: isGlob, plan: isGlob, agents: strings }, { exclude: all(isGlob), new: isTrue }],
};
const COMMON = { id: string, type: string, afterTurn: (value) => count(value) && value > 0, inTurn: isTrue, note: string, critical: string };
const NEEDS_ONE = { files_changed: ['none', 'only', 'added'], file_matches: ['all', 'any', 'not'], reply_matches: ['all', 'any', 'not'] };

/** Problems of one check as text lines. */
export function checkProblems(check, turnCount) {
  if (!record(check)) return ['a check must be an object'];
  const at = `check ${check.id ?? '?'}`;
  if (!Object.hasOwn(CHECK_TYPES, check.type ?? '')) return [`${at}: unknown type ${check.type}`];
  const [required, optional] = CHECK_TYPES[check.type];
  const known = { ...COMMON, ...optional, ...required };
  const problems = [];
  for (const key of ['id', ...Object.keys(required)]) if (!(key in check)) problems.push(`${at}: ${key} is missing`);
  for (const [key, value] of Object.entries(check)) {
    if (!Object.hasOwn(known, key)) problems.push(`${at}: unknown key ${key}`);
    else if (!known[key](value)) problems.push(`${at}: ${key} is not valid`);
  }
  if (NEEDS_ONE[check.type] && !NEEDS_ONE[check.type].some((key) => key in check)) {
    problems.push(`${at}: needs one of ${NEEDS_ONE[check.type].join(', ')}`);
  }
  if ((check.afterTurn ?? 1) > turnCount) problems.push(`${at}: afterTurn ${check.afterTurn} but the case has ${turnCount} turns`);
  return problems;
}

const ok = (detail) => ({ passed: true, detail });
const fail = (detail) => ({ passed: false, detail });
const verdict = (passed, detail) => ({ passed, detail });
const names = (items) => [...new Set(items)].sort().join(', ') || 'none';

function textProblems(text, check) {
  const problems = [];
  (check.all ?? []).forEach((pattern, i) => regex(pattern).test(text) || problems.push(`all[${i}] not found`));
  if (check.any && !check.any.some((pattern) => regex(pattern).test(text))) problems.push('none of any found');
  (check.not ?? []).forEach((pattern, i) => regex(pattern).test(text) && problems.push(`not[${i}] found`));
  return problems;
}

/** The one file that matches; { error } when there is none or more than one. */
function oneFile({ before, now }, { file, exclude = [], new: onlyNew }) {
  const found = [...now.files.keys()].filter(
    (path) => matchesAny(path, file) && !matchesAny(path, exclude) && !(onlyNew && before.files.has(path)),
  );
  if (found.length !== 1) return { error: `expected one file ${file}, found: ${names(found)}` };
  return { path: found[0], text: readFileSync(join(now.dir, found[0]), 'utf8') };
}

/**
 * Steps must happen one after the other; the steps inside a list may come in any order. Beyond that:
 *  - a `started` step fails if that agent had started before its turn came (unless an earlier step names it);
 *  - a `finished` step after an `edited` step needs a run that started after the edit, so an old review that ends late
 *    is not taken for a check of the fix.
 */
function order(events, steps) {
  let position = -1;
  let lastEdit = -1;
  const seen = new Set();
  const label = (step) => ['started', 'finished', 'edited'].filter((key) => key in step).map((key) => `${key} ${step[key]}`)[0];
  const matches = (event, step) => {
    if ('edited' in step) return event.kind === 'edit' && matchesAny(event.file, step.edited) && (!step.by || matchesAny(event.agent, step.by));
    const kind = 'started' in step ? 'agent_started' : 'agent_finished';
    if (event.kind !== kind || !matchesAny(event.agent, step.started ?? step.finished)) return false;
    if (step.prompt && !regex(step.prompt).test(event.firstPrompt)) return false;
    return !('finished' in step) || event.startSeq > lastEdit;
  };
  for (const [i, entry] of steps.entries()) {
    const group = [entry].flat();
    let end = position;
    const used = new Set();
    for (const step of group) {
      if ('started' in step && !seen.has(step.started)) {
        const early = events.findIndex((event, at) => at <= position && matches(event, step));
        if (early !== -1) return fail(`step ${i + 1}: ${step.started} had started before the previous step was done`);
      }
      const at = events.findIndex((event, index) => index > position && !used.has(index) && matches(event, step));
      if (at === -1) return fail(`step ${i + 1} (${label(step)}) did not happen after step ${i}`);
      used.add(at);
      end = Math.max(end, at);
    }
    for (const step of group) seen.add(step.started ?? step.finished);
    position = end;
    if (group.some((step) => 'edited' in step)) lastEdit = end;
  }
  return ok(`${steps.length} steps in order`);
}

function leaves(value) {
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(leaves);
  return [String(value)];
}

const GRADERS = {
  agent_started({ events }, { agent, min = 1 }) {
    const started = events.filter((event) => event.kind === 'agent_started');
    const hits = started.filter((event) => matchesAny(event.agent, agent)).length;
    return verdict(hits >= min, `${agent} started ${hits} times; started: ${names(started.map((event) => event.agent))}`);
  },
  agent_not_started({ events }, { agent }) {
    const hits = events.filter((event) => event.kind === 'agent_started' && matchesAny(event.agent, agent));
    return verdict(hits.length === 0, `started: ${names(hits.map((event) => event.agent))}`);
  },
  skill_loaded({ events }, { skill, byAgent = '*' }) {
    const loaded = events.filter((event) => event.skill && event.ok === true && matchesAny(event.agent, byAgent));
    return verdict(loaded.some((event) => matchesAny(event.skill, skill)), `loaded by ${byAgent}: ${names(loaded.map((event) => event.skill))}`);
  },
  skill_not_loaded({ events }, { skill, byAgent = '*' }) {
    // Only a refused call is proof that the skill was not loaded; a call without an answer is not.
    const hits = events.filter((event) => event.skill && event.ok !== false && matchesAny(event.agent, byAgent) && matchesAny(event.skill, skill));
    return verdict(hits.length === 0, `loaded: ${names(hits.map((event) => event.skill))}`);
  },
  order: ({ events }, { steps }) => order(events, steps),
  hook_blocked({ events }, { agent, tool, message = '(?:readonly-bash|spec-write-guard):' }) {
    const calls = events.filter((event) => event.kind === 'tool' && event.tool === tool && matchesAny(event.agent, agent));
    const blocked = calls.filter((event) => event.byHook && regex(message).test(event.message));
    return verdict(blocked.length > 0, `${tool} calls of ${agent}: ${calls.length}, blocked by the guard: ${blocked.length}`);
  },
  files_changed({ before, now }, { none, only, added }) {
    const paths = [...new Set([...before.files.keys(), ...now.files.keys()])].filter((path) => before.files.get(path) !== now.files.get(path));
    const outside = none ? paths : only ? paths.filter((path) => !matchesAny(path, only)) : [];
    if (outside.length) return fail(`changed but not allowed: ${names(outside)}`);
    if (added) {
      const hits = paths.filter((path) => !before.files.has(path) && matchesAny(path, added.file) && !matchesAny(path, added.exclude ?? []));
      if (hits.length !== added.count) return fail(`expected ${added.count} new files ${added.file}, found: ${names(hits)}`);
    }
    return ok(`changed: ${names(paths)}`);
  },
  file_matches(scope, check) {
    const file = oneFile(scope, check);
    if (file.error) return fail(file.error);
    const problems = textProblems(file.text, check);
    return verdict(problems.length === 0, `${file.path}: ${problems.join('; ') || 'matches'}`);
  },
  reply_matches({ events, turn }, check) {
    let text = turn.reply;
    if (check.agent) {
      const reports = events.filter((event) => event.kind === 'agent_finished' && matchesAny(event.agent, check.agent));
      if (!reports.length) return fail(`${check.agent} gave no report`);
      text = reports.at(-1).report;
    }
    const problems = textProblems(text, check);
    return verdict(problems.length === 0, problems.join('; ') || 'matches');
  },
  tool_input_not({ events, denials }, { pattern, tools, agent = '*' }) {
    const calls = events.filter((event) => event.kind === 'tool' && matchesAny(event.agent, agent));
    // A denied call has no agent name in the result event, so it always counts.
    const looked = [...calls, ...denials].filter((call) => !tools || tools.includes(call.tool));
    const hits = looked.filter(({ input }) => regex(pattern).test([JSON.stringify(input), ...leaves(input)].join('\n')));
    return verdict(hits.length === 0, `${looked.length} calls looked at, found in: ${names(hits.map((call) => call.tool))}`);
  },
  coverage_map(scope, check) {
    const spec = oneFile(scope, { file: check.spec, exclude: check.exclude, new: check.new });
    if (spec.error) return fail(spec.error);
    let source = spec.text;
    if (check.list === 'reply') source = scope.turn.reply;
    else if (check.list && check.list !== 'spec') {
      source = scope.events.findLast((event) => event.kind === 'agent_finished' && event.agent === check.list)?.report ?? '';
    }
    const list = section(source, check.section ?? 'requirements? coverage');
    if (!list.trim()) return fail('no coverage list');
    const known = criteria(spec.text);
    const problems = [];
    for (const { id, value } of check.requirements) {
      const lines = listItems(list).filter((line) => containsPhrase(line, value));
      const linked = lines.flatMap(idsIn);
      if (!lines.length) problems.push(`${id} is not in the list`);
      else if (!linked.length) problems.push(`${id} has no criterion`);
      else if (!linked.some((ac) => containsPhrase(known.get(ac) ?? '', value))) problems.push(`${id}: ${names(linked)} does not contain its value`);
    }
    return verdict(problems.length === 0, problems.join('; ') || `${check.requirements.length} requirements mapped`);
  },
  command({ now, runCommand, caseDir }, check) {
    const { exitCode, output, timedOut } = runCommand(check, now.dir, caseDir);
    if (timedOut) return fail('timed out');
    if (exitCode !== (check.exitCode ?? 0)) return fail(`exit code ${exitCode}, expected ${check.exitCode ?? 0}`);
    if (check.output && !regex(check.output).test(output)) return fail('expected output not found');
    return ok(`exit code ${exitCode}`);
  },
  requirements_found(scope, check) {
    const file = oneFile(scope, check);
    if (file.error) return { ...fail(file.error), noFile: true };
    const markers = file.text.match(/\[NEEDS CLARIFICATION:[^\]]*\]/g) ?? [];
    // The whole section, not only the AC lines: a criterion may use a term that is defined next to it.
    const text = [section(file.text, '^acceptance criteria'), section(file.text, '^terms'), section(file.text, 'NEEDS CLARIFICATION'), ...markers].join('\n');
    const missing = check.requirements.filter((item) => !item.all.every((pattern) => containsPhrase(text, pattern))).map((item) => item.id);
    return verdict(missing.length === 0, `missing in criteria and open questions: ${names(missing)}`);
  },
  plan_coverage(scope, check) {
    const spec = oneFile(scope, { file: check.spec, exclude: check.exclude, new: check.new });
    const plan = oneFile(scope, { file: check.plan, new: check.new });
    if (spec.error || plan.error) return fail(spec.error ?? plan.error);
    const problems = [];
    if (plan.path !== spec.path.replace(/\.md$/, '.plan.md')) problems.push(`${plan.path} is not next to ${spec.path}`);
    const known = [...criteria(spec.text).keys()];
    if (!known.length) problems.push('the spec has no criteria');
    const rows = section(plan.text, '^coverage').split('\n').filter((line) => line.trim().startsWith('|'));
    const covered = rows.flatMap((line) => idsIn(line.split('|')[1] ?? ''));
    const used = [...covered, ...[...plan.text.matchAll(/^\W*covers:(.*)$/gm)].flatMap((match) => idsIn(match[1]))];
    const missing = known.filter((id) => !covered.includes(id));
    const unknown = used.filter((id) => !known.includes(id));
    if (missing.length) problems.push(`not covered: ${names(missing)}`);
    if (unknown.length) problems.push(`not in the spec: ${names(unknown)}`);
    const agents = planUnits(plan.text).map((unit) => unit.agent).filter((agent) => agent && agent !== 'main');
    const wrong = agents.filter((agent) => !check.agents.includes(agent));
    if (!agents.length) problems.push('no unit with an implementer');
    if (wrong.length) problems.push(`wrong agents: ${names(wrong)}`);
    return verdict(problems.length === 0, problems.join('; ') || `${known.length} criteria, agents: ${names(agents)}`);
  },
};

function gradeAt(check, number, context) {
  const { run, trees } = context;
  const inScope = (turn) => (check.inTurn ? turn === number : turn <= number);
  // startSeq of an event points into the whole list, so events out of scope are blanked and not removed.
  const events = run.events.map((event) => (inScope(event.turn) ? event : { kind: 'out-of-scope' }));
  return GRADERS[check.type](
    {
      ...context,
      events,
      turn: run.turns[number - 1],
      denials: run.turns.filter((turn) => inScope(turn.number)).flatMap((turn) => turn.denials),
      before: check.inTurn ? trees[number - 1] : trees[0],
      now: trees[number],
    },
    check,
  );
}

/**
 * Grades all checks. The first result, `run-finished`, is automatic: every turn must have ended without an error.
 * A turn that a service failure ended and that was sent again is left out. A check of a turn that did not finish fails. A critical error is still looked for in the last state there is.
 */
export function gradeChecks(checks, context, turnCount) {
  const { run, trees } = context;
  const done = run.turns.filter((turn) => turn.finished).length;
  const replaced = replacedTurns(run).length;
  const wanted = turnCount - replaced;
  const note = replaced ? `, ${replaced} left out after a service failure` : '';
  const results = [{ id: 'run-finished', ...verdict(done === wanted, `${done} of ${wanted} turns finished${note}`) }];
  for (const check of checks) {
    const number = check.afterTurn ?? turnCount;
    const finished = run.turns[number - 1]?.finished && trees[number];
    const last = Math.min(number, run.turns.length, trees.length - 1);
    let graded = null;
    if (finished) graded = gradeAt(check, number, context);
    else if (check.critical && last > 0) graded = gradeAt(check, last, context);
    const { passed, detail } = finished ? graded : fail(`turn ${number} did not finish`);
    const critical = check.critical && graded && !graded.passed && !graded.noFile;
    results.push({ id: check.id, passed, detail, ...(critical && { critical: check.critical }) });
  }
  return results;
}
