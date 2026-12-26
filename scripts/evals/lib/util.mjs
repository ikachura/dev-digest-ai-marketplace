// Files, hashes, Git and the cleaning of everything that is published.
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { git } from '../../lib/plugins.mjs';

/** Wrong usage or a wrong setup: exit code 2. */
export class UsageError extends Error {}
/** The $40 limit: exit code 3. */
export class BudgetError extends Error {}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const round = (usd) => Math.round(usd * 1e6) / 1e6;
export const sum = (values) => round(values.reduce((total, value) => total + value, 0));

/** Local calendar date, as the person who runs the evals sees it. */
export function today(now = new Date()) {
  const two = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function writeText(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, file);
}
export const writeJson = (file, value) => writeText(file, `${JSON.stringify(value, null, 2)}\n`);

/** Removes home and temporary paths, addresses and session IDs. Published files go through this. */
export function clean(text) {
  // The second form is a path that was written below another folder.
  const places = [[homedir(), '<home>'], [homedir().slice(1), '<home>'], [tmpdir().replace(/\/$/, ''), '<tmp>']];
  let result = text;
  for (const [path, name] of places) result = result.replaceAll(`/private${path}`, name).replaceAll(path, name);
  return result
    .replace(/(?<![\w.-])(?:\/private)?\/(?:var\/folders|tmp)\/[^\s"'`,;)\\]*/g, '<tmp>')
    .replace(/(?:\/Users|\/home)\/[^\s"'`,;:)\\]+/g, '<home>')
    .replace(/-Users-[\w-]+/g, '<home>')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>')
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '<id>');
}

/** Writes a file that is committed. */
export const publishJson = (file, value) => writeText(file, `${clean(JSON.stringify(value, null, 2))}\n`);

const SKIPPED = new Set(['.git', 'node_modules', '.DS_Store']);

/** The state of a project folder: { dir, files: Map(relative path → hash) }, without .git and node_modules. */
export function readTree(dir) {
  const files = new Map();
  const visit = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (SKIPPED.has(entry.name)) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.set(relative(dir, path), sha256(readFileSync(path)));
      else if (entry.isSymbolicLink()) files.set(relative(dir, path), `link ${readlinkSync(path)}`);
    }
  };
  visit(dir);
  return { dir, files };
}

/** Copies a project folder with the same rule. */
export const copyTree = (from, to) =>
  cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (path) => !SKIPPED.has(path.split('/').at(-1)) || path === from,
  });

export const exists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

const RESULTS = [/^docs\/evals\//, /^docs\/COST-BASELINE\.md$/];

/** Changed and new files, without the ones that only hold results. */
export function dirtyFiles(root, allowed = RESULTS) {
  return git(root, ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'])
    .split('\0')
    .filter(Boolean)
    .map((line) => line.slice(3))
    .filter((path) => !allowed.some((pattern) => pattern.test(path)));
}

/** The commit a batch runs on. The tree must be clean, so that the commit really names what ran. */
export function cleanCommit(root) {
  const dirty = dirtyFiles(root);
  if (dirty.length) throw new UsageError(`commit these files first, a run must belong to a commit: ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? ', …' : ''}`);
  return git(root, ['rev-parse', 'HEAD']).trim();
}
