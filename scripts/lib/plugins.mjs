// Shared library of the marketplace scripts. Node built-ins only.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MANIFEST = '.claude-plugin/plugin.json';

// `.in_use` and `.orphaned_at` are notes that Claude Code keeps inside an installed plugin.
const SKIPPED = new Set(['.git', 'node_modules', '.DS_Store', '.eval-runs', '.in_use', '.orphaned_at']);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export function git(root, args, options = {}) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
    ...options,
  });
}

export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}

function walk(dir, prefix = '') {
  const files = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (SKIPPED.has(entry.name)) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...walk(dir, path));
    else files.push(path);
  }
  return files;
}

const isPresent = (file) => lstatSync(file, { throwIfNoEntry: false }) !== undefined;

/**
 * Files below `dir` as sorted relative paths with `/`. In a Git work tree: tracked and new files, without the
 * ignored ones. Elsewhere, or when Git ignores the whole folder: everything on disk.
 */
export function listFiles(dir) {
  let files = [];
  try {
    files = git(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
      .split('\0')
      .filter((file) => file && !file.split('/').some((part) => SKIPPED.has(part)) && isPresent(join(dir, file)));
  } catch {
    // Not a Git work tree.
  }
  if (files.length === 0) files = walk(dir);
  return [...new Set(files)].sort(compare);
}

/** Bytes of a file; for a symbolic link its target, as Git stores it. */
export function readBytes(file) {
  return lstatSync(file).isSymbolicLink() ? Buffer.from(readlinkSync(file)) : readFileSync(file);
}

/** Plugin content is everything in the plugin's folder except its metadata file and its evals. */
export const isPluginContent = (path) => path !== 'catalog.json' && !path.startsWith('evals/');

/** Folders below plugins/, sorted: [{ name, dir }]. `name` is the folder name. */
export function listPlugins(root = REPO_ROOT) {
  const parent = join(root, 'plugins');
  if (!existsSync(parent)) return [];
  return readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, dir: join(parent, entry.name) }))
    .sort((a, b) => compare(a.name, b.name));
}

export const readManifest = (dir) => readJson(join(dir, MANIFEST));
export const readCatalog = (dir) => readJson(join(dir, 'catalog.json'));
export const readMarketplace = (root = REPO_ROOT) => readJson(join(root, '.claude-plugin/marketplace.json'));

function scalar(text) {
  const value = text.trim();
  if (value.startsWith('"')) {
    const end = value.match(/^"(?:[^"\\]|\\.)*"/);
    if (!end) throw new Error(`unclosed quote: ${value.slice(0, 40)}`);
    return JSON.parse(end[0]);
  }
  if (value.startsWith("'")) {
    const end = value.match(/^'(?:[^']|'')*'/);
    if (!end) throw new Error(`unclosed quote: ${value.slice(0, 40)}`);
    return end[0].slice(1, -1).replaceAll("''", "'");
  }
  const plain = value.replace(/\s+#.*$/, '');
  if (plain === 'true') return true;
  if (plain === 'false') return false;
  return plain;
}

/** Splits at commas that stand outside quotes and brackets: `Read, Bash(a, b)` has two items. */
function splitList(text) {
  const items = [];
  let item = '';
  let quote = '';
  let depth = 0;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    if (char === ',' && !quote && depth === 0) {
      items.push(item);
      item = '';
    } else item += char;
  }
  items.push(item);
  return items.filter((part) => part.trim()).map(scalar);
}

/**
 * Reads the YAML subset used in agents and skills: top-level scalars, quoted strings, `>` and `|` blocks, inline and
 * block lists. The content of a nested map is returned as its raw text. Returns { data, body }; data is null when the
 * file has no frontmatter.
 */
export function readFrontmatter(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!match) return { data: null, body: text };
  const data = {};
  const lines = match[1].split('\n');
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    i += 1;
    if (!line.trim() || line.startsWith('#')) continue;
    const pair = line.match(/^([\w-]+):(?:\s+(.*))?$/);
    if (!pair) throw new Error(`${file}: cannot read frontmatter line "${line.slice(0, 60)}"`);
    const [, key, raw = ''] = pair;
    const block = [];
    while (i < lines.length && (/^\s/.test(lines[i]) || lines[i] === '' || (!raw && /^- /.test(lines[i])))) {
      block.push(lines[i]);
      i += 1;
    }
    const content = block.filter((entry) => entry.trim());
    const value = raw.trim();
    if (/^[>|][+-]?$/.test(value)) {
      const indent = content.length ? content[0].match(/^\s*/)[0].length : 0;
      const cut = block.map((entry) => entry.slice(indent));
      data[key] = (value.startsWith('|') ? cut.join('\n') : cut.map((entry) => entry || '\n').join(' ').replace(/ *\n */g, '\n')).trim();
    } else if (value.startsWith('[')) {
      const whole = [value, ...content.map((entry) => entry.trim())].join(' ');
      if (!whole.endsWith(']')) throw new Error(`${file}: unclosed list in "${key}"`);
      data[key] = splitList(whole.slice(1, -1));
    } else if (value) {
      data[key] = scalar([value, ...content.map((entry) => entry.trim())].join(' '));
    } else if (content.length && content.every((entry) => /^\s*- /.test(entry))) {
      data[key] = content.map((entry) => scalar(entry.replace(/^\s*- /, '')));
    } else {
      data[key] = block.join('\n').trimEnd();
    }
  }
  return { data, body: text.slice(match[0].length) };
}

/** Agents and skills of a plugin folder: { agents: [{ name, file, path }], skills: [...] }; path is relative to dir. */
export function listComponents(dir) {
  const files = listFiles(dir);
  const read = (path, name) => {
    let declared;
    try {
      declared = readFrontmatter(join(dir, path)).data?.name;
    } catch {
      // claude plugin validate reports broken frontmatter.
    }
    return { name, declared, path, file: join(dir, path) };
  };
  return {
    agents: files.filter((path) => /^agents\/[^/]+\.md$/.test(path)).map((path) => read(path, basename(path, '.md'))),
    skills: files.filter((path) => /^skills\/[^/]+\/SKILL\.md$/.test(path)).map((path) => read(path, path.split('/')[1])),
  };
}

/** SHA-256 over the sorted lines `<relative path>\0<sha256 of file>` (each ends with a line feed). */
const hashEntries = (entries) =>
  sha256(
    entries
      .filter(([path]) => isPluginContent(path))
      .sort((a, b) => compare(a[0], b[0]))
      .map(([path, bytes]) => `${path}\0${sha256(bytes)}\n`)
      .join(''),
  );

/** Content hash of a plugin folder on disk. */
export const contentHash = (dir) => hashEntries(listFiles(dir).map((path) => [path, readBytes(join(dir, path))]));

/** Files of plugins/<name> at a Git ref as Map(relative path → Buffer); empty when the plugin does not exist there. */
export function filesAt(ref, name, root = REPO_ROOT) {
  const commit = git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]).trim();
  const prefix = `plugins/${name}/`;
  const entries = git(root, ['ls-tree', '-r', '-z', '--full-tree', commit, '--', prefix])
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [info, path] = line.split('\t');
      const [, type, id] = info.split(' ');
      return { type, id, path: path.slice(prefix.length) };
    })
    .filter((entry) => entry.type === 'blob');
  const files = new Map();
  if (entries.length === 0) return files;
  const output = git(root, ['cat-file', '--batch'], {
    encoding: 'buffer',
    input: Buffer.from(`${entries.map((entry) => entry.id).join('\n')}\n`),
  });
  let offset = 0;
  for (const { path } of entries) {
    const end = output.indexOf(10, offset);
    const size = Number(output.subarray(offset, end).toString().split(' ')[2]);
    files.set(path, output.subarray(end + 1, end + 1 + size));
    offset = end + 1 + size + 1;
  }
  return files;
}

/** Content hash of plugins/<name> at a Git ref; null when the plugin does not exist there. Throws for an unknown ref. */
export function contentHashAt(ref, name, root = REPO_ROOT) {
  const files = filesAt(ref, name, root);
  return files.size === 0 ? null : hashEntries([...files]);
}

/** Dependencies of a manifest as [{ name, version }]; a plain string means any version. */
export const dependenciesOf = (manifest) =>
  (manifest.dependencies ?? []).map((entry) => (typeof entry === 'string' ? { name: entry } : entry));

/** Names of all direct and indirect dependencies, dependencies first, without the plugin itself. Throws on a cycle. */
export function dependencyClosure(name, root = REPO_ROOT) {
  const done = [];
  const visit = (current, trail) => {
    if (trail.includes(current)) throw new Error(`dependency cycle: ${[...trail, current].join(' -> ')}`);
    if (done.includes(current)) return;
    for (const dependency of dependenciesOf(readManifest(join(root, 'plugins', current)))) {
      visit(dependency.name, [...trail, current]);
    }
    done.push(current);
  };
  visit(name, []);
  return done.slice(0, -1);
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseVersion(version) {
  const match = typeof version === 'string' ? version.match(VERSION) : null;
  if (!match) throw new Error(`not a version x.y.z: ${version}`);
  return match.slice(1).map(Number);
}

/** Negative, zero or positive, like a sort function. */
export function compareVersions(a, b) {
  const [left, right] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i += 1) if (left[i] !== right[i]) return left[i] - right[i];
  return 0;
}

/** Supports exactly two kinds of range, `x.y.z` and `^x.y.z`; anything else throws. */
export function satisfies(version, range) {
  const value = parseVersion(version);
  if (typeof range !== 'string') throw new Error(`not a range: ${range}`);
  if (!range.startsWith('^')) {
    parseVersion(range);
    return compareVersions(version, range) === 0;
  }
  const base = parseVersion(range.slice(1));
  if (compareVersions(version, range.slice(1)) < 0) return false;
  const fixed = base.findIndex((part) => part !== 0);
  return base.slice(0, (fixed === -1 ? 2 : fixed) + 1).every((part, i) => part === value[i]);
}

export const releaseTag = (name, version) => `${name}--v${version}`;

/** Release tags of a plugin, for example ['sdd-engineering--v1.0.0']. */
export const releaseTags = (name, root = REPO_ROOT) =>
  git(root, ['tag', '--list', `${name}--v*`]).split('\n').filter(Boolean);

/** Plugins a recorded case loaded: its `plugins`, otherwise its `uses` with all their dependencies. */
function loadedBy(entry, root) {
  if (entry.plugins) return Array.isArray(entry.plugins) ? entry.plugins : Object.keys(entry.plugins);
  return (entry.uses ?? []).flatMap((name) => {
    try {
      return [name, ...dependencyClosure(name, root)];
    } catch {
      return [name];
    }
  });
}

/**
 * The newest recorded results that used a plugin: [{ record, date, pluginVersion }], `record` as in catalog.json.
 * More than one item means several records of the same newest day. A case without runs does not count.
 */
export function newestRecords(name, root = REPO_ROOT) {
  const dir = join(root, 'docs/evals/records');
  if (!existsSync(dir)) return [];
  const found = [];
  for (const file of readdirSync(dir).filter((entry) => entry.endsWith('.json')).sort(compare)) {
    const record = readJson(join(dir, file));
    const used = (record.cases ?? []).some((entry) => entry.runs?.length > 0 && loadedBy(entry, root).includes(name));
    if (!used) continue;
    found.push({ record: `docs/evals/records/${file}`, date: record.date, pluginVersion: record.plugins?.[name]?.version });
  }
  const newest = found.reduce((max, entry) => (entry.date > max ? entry.date : max), '');
  return found.filter((entry) => entry.date === newest);
}

export const toPosix = (path) => path.split(sep).join('/');
export const relativePosix = (from, to) => toPosix(relative(from, to));
