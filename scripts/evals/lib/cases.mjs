// Reads and checks the eval cases, and computes the hashes that decide whether an old result still counts (plan, D9).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { compareVersions, contentHash, dependencyClosure, listFiles, listPlugins, parseVersion, readBytes, readJson, readManifest } from '../../lib/plugins.mjs';
import { checkProblems } from './checks.mjs';
import { UsageError, sha256 } from './util.mjs';

export const EVALS = 'scripts/evals';
const MODEL = /^claude-[a-z]+-\d[\w-]*$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const text = (value) => typeof value === 'string' && value.trim() !== '';
const texts = (value) => Array.isArray(value) && value.every(text);

const CASE_KEYS = {
  id: (value) => text(value) && /^[a-z0-9-]+$/.test(value),
  behavior: text,
  note: text,
  uses: (value) => texts(value) && value.length > 0,
  since: (value) => {
    try {
      return !!parseVersion(value);
    } catch {
      return false;
    }
  },
  fixture: (value) => text(value) && /^[a-z0-9-]+$/.test(value),
  model: (value) => text(value) && MODEL.test(value),
  effort: (value) => value === null || EFFORTS.includes(value),
  subagentModel: (value) => value === null || (text(value) && MODEL.test(value)),
  limitUsd: (value) => Number.isFinite(value) && value > 0 && value <= 10,
  allowedTools: texts,
  turns: (value) => Array.isArray(value) && value.length > 0,
  checks: (value) => Array.isArray(value) && value.length > 0,
};
const OPTIONAL = ['note', 'subagentModel', 'allowedTools'];

/** Rules that would allow what no automated run may do. */
const FORBIDDEN_TOOL = /^(?:Bash|Bash\(\s*\*?\s*\)|Bash\((?:git(?: \*|\*|:\*)|.*\bpush\b|gh\b).*\))$/;

/** Problems of a case as text lines. `optional` names keys that this kind of file may leave out. */
export function caseProblems(item, dir, optional = OPTIONAL) {
  const problems = [];
  for (const key of Object.keys(CASE_KEYS)) if (!(key in item) && !optional.includes(key)) problems.push(`${key} is missing`);
  for (const [key, value] of Object.entries(item)) {
    if (!Object.hasOwn(CASE_KEYS, key)) problems.push(`unknown key ${key}`);
    else if (!CASE_KEYS[key](value)) problems.push(`${key} is not valid`);
  }
  if (problems.length) return problems;
  item.turns.forEach((turn, i) => {
    const unknown = Object.keys(turn).filter((key) => !['promptFile', 'allowedTools'].includes(key));
    if (unknown.length) problems.push(`turn ${i + 1}: unknown key ${unknown.join(', ')}`);
    if (!text(turn.promptFile) || basename(turn.promptFile) !== turn.promptFile) problems.push(`turn ${i + 1}: promptFile must be a file name`);
    else if (!existsSync(join(dir, turn.promptFile))) problems.push(`turn ${i + 1}: ${turn.promptFile} does not exist`);
    else if (!/^[^\s-]/.test(readFileSync(join(dir, turn.promptFile), 'utf8'))) problems.push(`turn ${i + 1}: the prompt is empty or starts with "-" or a space`);
    if ('allowedTools' in turn && !texts(turn.allowedTools)) problems.push(`turn ${i + 1}: allowedTools is not valid`);
  });
  for (const tool of [item, ...item.turns].flatMap((part) => (texts(part.allowedTools) ? part.allowedTools : []))) {
    if (FORBIDDEN_TOOL.test(tool)) problems.push(`allowedTools: ${tool} is too wide, or allows a push`);
  }
  for (const check of item.checks) {
    problems.push(...checkProblems(check, item.turns.length));
    if (check?.heldOut && !existsSync(join(dir, String(check.heldOut.from)))) problems.push(`check ${check.id}: ${check.heldOut.from} does not exist`);
  }
  const ids = item.checks.map((check) => check?.id);
  if (new Set(ids).size !== ids.length || ids.includes('run-finished')) problems.push('check ids must be unique, and not run-finished');
  return problems;
}

/** Reads a case or a scenario and adds what the runner needs. Throws with all problems. */
export function readCase(file, { dir = dirname(file), optional } = {}) {
  const item = readJson(file);
  const problems = caseProblems(item, dir, optional);
  if (problems.length) throw new UsageError(`${file}:\n  ${problems.join('\n  ')}`);
  return {
    subagentModel: null,
    allowedTools: [],
    ...item,
    dir,
    file,
    turns: item.turns.map((turn) => ({ allowedTools: [], ...turn, prompt: readFileSync(join(dir, turn.promptFile), 'utf8').trim() })),
  };
}

/** Plugins a case loads: its `uses` with all their dependencies, sorted. */
export const loadedPlugins = (uses, root) => [...new Set(uses.flatMap((name) => [name, ...dependencyClosure(name, root)]))].sort();

/** All cases of plugins/<owner>/evals/<case>/case.json, sorted by id. */
export function loadCases(root) {
  const cases = [];
  const problems = [];
  const known = listPlugins(root).map((plugin) => plugin.name);
  for (const { name: owner, dir } of listPlugins(root)) {
    const evals = join(dir, 'evals');
    if (!existsSync(evals)) continue;
    for (const entry of readdirSync(evals).filter((name) => statSync(join(evals, name)).isDirectory())) {
      const file = join(evals, entry, 'case.json');
      try {
        if (!existsSync(file)) throw new UsageError(`${file} does not exist`);
        const item = { ...readCase(file), owner };
        const at = `plugins/${owner}/evals/${entry}/case.json`;
        if (item.id !== entry) problems.push(`${at}: id must be the folder name`);
        const unknown = item.uses.filter((name) => !known.includes(name));
        if (unknown.length) problems.push(`${at}: unknown plugin ${unknown.join(', ')}`);
        else if (!loadedPlugins(item.uses, root).includes(owner)) problems.push(`${at}: the case does not load its owner ${owner}`);
        if (!existsSync(join(root, EVALS, 'fixtures', item.fixture))) problems.push(`${at}: fixture ${item.fixture} does not exist`);
        if (cases.some((other) => other.id === item.id)) problems.push(`${at}: id ${item.id} is used twice`);
        cases.push(item);
      } catch (error) {
        problems.push(error.message);
      }
    }
  }
  if (problems.length) throw new UsageError(problems.join('\n'));
  return cases.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** A case belongs to the suite from the version of its owner on that `since` names. */
export const isDue = (item, root) => compareVersions(readManifest(join(root, 'plugins', item.owner)).version, item.since) >= 0;

const hashFolder = (dir) => listFiles(dir).map((path) => `${path}\0${sha256(readBytes(join(dir, path)))}\n`).join('');
const GRADING = ['checks.mjs', 'grade.mjs', 'stream.mjs', 'text.mjs', 'tree.mjs'];

/** Hash of the code that turns a stored run into a verdict. */
export const gradingHash = (root) => sha256(GRADING.map((name) => `${name}\0${sha256(readFileSync(join(root, EVALS, 'lib', name)))}\n`).join(''));

/** Hash of what a run was given: the case folder and its fixture. */
export const inputHash = (item, root) => sha256(`${hashFolder(item.dir)}\n${hashFolder(join(root, EVALS, 'fixtures', item.fixture))}`);

export const caseHash = (item, root) => sha256(`${inputHash(item, root)}\n${gradingHash(root)}`);

/** { name: { version, contentHash } } of plugins below `root`. */
export const pluginFacts = (names, root) =>
  Object.fromEntries(
    names.map((name) => {
      const dir = join(root, 'plugins', name);
      return [name, { version: readManifest(dir).version, contentHash: contentHash(dir) }];
    }),
  );

/**
 * What the cost experiment freezes: every input but the plugins (plan, U6 step 4). `runner` is all code of the evals.
 */
export function experimentHashes(root, fixture) {
  const files = listFiles(join(root, EVALS)).filter((path) => !path.startsWith('fixtures/'));
  const hash = (keep) => sha256(files.filter(keep).map((path) => `${path}\0${sha256(readBytes(join(root, EVALS, path)))}\n`).join(''));
  return {
    config: hash((path) => path === 'cost-config.json'),
    scenario: hash((path) => path === 'scenario/fixed.json' || path.startsWith('scenario/fixed/')),
    judge: hash((path) => path.startsWith('judge/')),
    checks: gradingHash(root),
    runner: hash((path) => path === 'run.mjs' || path.startsWith('lib/')),
    library: sha256(readFileSync(join(root, 'scripts/lib/plugins.mjs'))),
    fixture: sha256(hashFolder(join(root, EVALS, 'fixtures', fixture))),
  };
}
