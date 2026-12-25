#!/usr/bin/env node
// Free checks of the marketplace and its plugins. Node built-ins only, no network, no model.
//
// Usage: node scripts/validate.mjs [--base <ref>] [--claude] [--root <repo>]
//   --claude  also runs `claude plugin validate --strict` (check 1)
//   --base    compares plugin content with this commit (check 7)
//
// Every problem is one line: [check] file: reason. The checks:
//   1    claude plugin validate --strict passes for the marketplace and every plugin
//   2    folder, manifest name and catalog entry are the same; the same for agents and skills
//   3    dependencies, version ranges and full names plugin:component exist
//   4    required files, owner, CODEOWNERS, catalog.json and its last eval
//   5    no DevDigest tie, home path, secret, Cyrillic text or MCP server; no skill that
//        pre-approves every Bash, Write or Edit call
//   6    the changelog has an entry for the version
//   7    changed content of a released plugin has a higher version than the base
//   D6   the copies of the read-only guard are byte-identical
//   LINK relative links and ${CLAUDE_PLUGIN_ROOT} / ${CLAUDE_SKILL_DIR} paths exist
// Exceptions for 5 and LINK stand in scripts/validate-allow.json: { file, pattern, reason }. `file` is a path, or a folder
// with a slash at the end; `pattern` is a regular expression that must match the whole finding.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  MANIFEST, REPO_ROOT, compareVersions, contentHash, contentHashAt, dependenciesOf, dependencyClosure, filesAt, git,
  isPluginContent, listComponents, listFiles, listPlugins, newestRecords, parseVersion, readBytes, readCatalog,
  readFrontmatter, readJson,
  readManifest, readMarketplace, releaseTags, satisfies,
} from './lib/plugins.mjs';

export const OWNER = 'ikachura';
const MARKETPLACE_NAME = 'dev-digest-ai-marketplace';
const REQUIRED_FILES = ['README.md', 'CHANGELOG.md', 'COMPATIBILITY.md', MANIFEST, 'catalog.json'];
const SCHEMA = readJson(join(REPO_ROOT, 'docs/catalog.schema.json'));

// ---------------------------------------------------------------- catalog.json

const KEYWORDS = new Set([
  '$schema', 'type', 'const', 'enum', 'oneOf', 'required', 'properties', 'additionalProperties', 'items', 'pattern', 'minLength',
]);
const typeOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

/** Errors of a value against the JSON Schema keywords that docs/catalog.schema.json uses. */
export function schemaErrors(value, schema = SCHEMA, at = 'catalog') {
  const unknown = Object.keys(schema).find((key) => !KEYWORDS.has(key));
  if (unknown) throw new Error(`docs/catalog.schema.json: keyword "${unknown}" is not supported by validate.mjs`);
  if (schema.oneOf) {
    const results = schema.oneOf.map((option) => schemaErrors(value, option, at));
    const valid = results.filter((errors) => errors.length === 0).length;
    if (valid === 1) return [];
    if (valid > 1) return [`${at} matches more than one allowed form`];
    return value === null ? [`${at} must not be null`] : results.at(-1);
  }
  if ('const' in schema && value !== schema.const) return [`${at} must be ${JSON.stringify(schema.const)}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} must be one of ${schema.enum.join(', ')}`];
  const type = typeOf(value);
  if (schema.type && ![schema.type].flat().includes(type)) return [`${at} must be ${[schema.type].flat().join(' or ')}, not ${type}`];
  const errors = [];
  if (type === 'string') {
    if (schema.minLength && value.length < schema.minLength) errors.push(`${at} must not be empty`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at} does not match ${schema.pattern}`);
  }
  if (type === 'array' && schema.items) value.forEach((item, i) => errors.push(...schemaErrors(item, schema.items, `${at}[${i}]`)));
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) errors.push(`${at}.${key} is missing`);
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties ?? {}, key)) errors.push(...schemaErrors(item, schema.properties[key], `${at}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${at}.${key} is not a known key`);
    }
  }
  return errors;
}

const isRealDate = (text) => {
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};

/** Schema errors plus the rules that the schema cannot express. */
export function catalogErrors(catalog) {
  const errors = schemaErrors(catalog);
  if (errors.length) return errors;
  if ((catalog.status === 'deprecated') !== (catalog.deprecation !== null)) {
    errors.push('catalog.deprecation must be an object exactly when catalog.status is deprecated');
  }
  if (catalog.lastEval && !isRealDate(catalog.lastEval.date)) errors.push('catalog.lastEval.date is not a real date');
  return errors;
}

// ---------------------------------------------------------------- text rules of check 5

const TIES = [
  /mcp__devdigest\w*/gi,
  /@devdigest\/[\w-]*/gi,
  /\breviewer-core\b/g,
  /\brepo-intel\b/g,
  /(?<![\w-])\.agents\/[\w./-]*/g,
  /(?<!\w)AGENTS\.local\.md\b/g,
  /\b(?:check-onion|check-shared-sync|route-skills)\b/g,
  /\bpr-self-review\b/g,
  /\b(?:test-writer(?:-\w+)?|doc-writer)\b/g,
  /(?:(?<![\w./-])|(?<![\w.])\.\/)(?:server|client)\/(?:src|specs|clones|test|INSIGHTS\.md|AGENTS\.md)\b/g,
  /\bvendor\/shared\b/g,
  /\bdocs\/(?:agent-prompts|skills-catalog)\b/g,
  /\bscripts\/(?:dev|e2e)\.sh\b/g,
  /\b(?:INJECTION_GUARD|wrapUntrusted|refreshPullsLists)\b/g,
  /\bsimple-git\.ts\b/g,
];
const PRODUCT_NAME = /\bdev-?digest\w*/gi;
/** The product may be named as the origin of a text here, but its paths, packages and tools may not. */
const ORIGIN_NOTES = /^(?:README|CHANGELOG|THIRD-PARTY-NOTICES)\.md$/;
const OWN_LINKS = new RegExp(`https://github\\.com/${OWNER}/dev-digest[^\\s)>"'\`]*|${OWNER}/dev-digest(?:-ai-marketplace)?|${MARKETPLACE_NAME}(?:-stable)?`, 'g');

const USER_PLACEHOLDERS = new Set([
  'user', 'users', 'username', 'user-name', 'your-name', 'yourname', 'name', 'you', 'me', 'someone', 'somebody', 'example',
  'runner', 'node', 'shared', 'alice', 'bob', 'jane', 'john',
]);
const HOME_PATHS = [
  /(?<![\w.-])\/Users\/([\w.-]+)/g,
  /(?<![\w.-])\/home\/([\w.-]+)\//g,
  /\b[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)([\w.-]+)/g,
  // Claude Code turns a project path into a folder name: /Users/name/x becomes -Users-name-x.
  /(?<!\w)-Users-([A-Za-z0-9]+)-/g,
];

const SECRETS = [
  /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bglpat-[\w-]{20,}/g,
  /\bnpm_[A-Za-z0-9]{36}\b/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bxox[abeoprs]-[\w-]{10,}/g,
  /\bAIza[\w-]{35}/g,
  /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g,
];
// Example code is full of names such as password, so an assigned value must also look random.
const ASSIGNED_SECRET = /\b[\w-]{0,40}(?:api[_-]?key|secret|token|passw(?:or)?d)\b["']?\s*[:=]\s*["'`]?([A-Za-z0-9+/_=-]{20,})/gi;
const looksRandom = (value) => /\d/.test(value) && /[a-z]/.test(value) && (/[A-Z]/.test(value) || /^[0-9a-f]+$/.test(value));

const CYRILLIC = /\p{Script=Cyrillic}[\p{Script=Cyrillic}\s]*/gu;
const EVAL_INPUTS = /^(?:plugins\/[^/]+\/evals\/|scripts\/evals\/(?:fixtures|scenario)\/)/;

/** Findings of one line as [{ kind, match }]. `pluginPath` is the path inside a plugin's content, or null. */
export function lineFindings(line, { file, pluginPath }) {
  const found = [];
  const add = (kind, regex, text = line, keep = () => true) => {
    for (const match of text.matchAll(regex)) if (keep(match)) found.push({ kind, match: match[0].trim() });
  };
  if (pluginPath !== null) {
    const text = line.replace(OWN_LINKS, (own) => ' '.repeat(own.length));
    for (const tie of TIES) add('DevDigest tie', tie, text);
    if (!ORIGIN_NOTES.test(pluginPath)) add('DevDigest tie', PRODUCT_NAME, text);
  }
  for (const path of HOME_PATHS) {
    add('home path', path, line, (match) => !USER_PLACEHOLDERS.has(match[1].toLowerCase()) && /\w/.test(match[1]));
  }
  // Checksums of a lockfile are random text, not secrets.
  const withoutChecksums = line.replace(/\bsha(?:256|384|512)-[A-Za-z0-9+/=]+/g, '');
  for (const secret of SECRETS) add('likely secret', secret, withoutChecksums);
  add('likely secret', ASSIGNED_SECRET, withoutChecksums, (match) => looksRandom(match[1]));
  if (!EVAL_INPUTS.test(file)) add('Cyrillic text', CYRILLIC);
  return found;
}

/** Tools of a skill's `allowed-tools` that are pre-approved without a limit: `Bash`, `Bash(*)`, but not `Bash(git log *)`. */
export function unlimitedTools(allowedTools) {
  const text = [allowedTools ?? ''].flat().join(' ').replace(/\(\s*:?\**\s*\)/g, '').replace(/[\w-]+\([^)]*\)/g, ' ');
  return [...new Set(text.match(/\b(?:Bash|Write|Edit)\b/g))];
}

// ---------------------------------------------------------------- helpers

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const shorten = (text) => (text.length > 60 ? `${text.slice(0, 57)}...` : text);
/** A secret must not be repeated in a public CI log. */
const show = ({ kind, match }) => (kind === 'likely secret' ? `${match.slice(0, 6)}… (${match.length} characters)` : shorten(match));

/** Text files of the repository: Map(path → text). */
function readTexts(root) {
  const texts = new Map();
  for (const file of listFiles(root)) {
    if (/(?:^|\/)node_modules\//.test(file) || !lstatSync(join(root, file)).isFile()) continue;
    const bytes = readFileSync(join(root, file));
    if (!bytes.subarray(0, 8000).includes(0)) texts.set(file, bytes.toString('utf8'));
  }
  return texts;
}

/** Same text with fenced blocks, code spans and HTML comments blanked, line numbers kept. */
function withoutCode(text) {
  let fence = null;
  const lines = text.split('\n').map((line) => {
    const mark = line.match(/^\s*(?:>\s*)?(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
      return '';
    }
    if (mark) {
      fence = mark[1];
      return '';
    }
    return line.replace(/(`+)(?!`).*?(?<!`)\1(?!`)/g, '');
  });
  return lines.join('\n').replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ''));
}

function readAllowList(root) {
  const file = join(root, 'scripts/validate-allow.json');
  const entries = existsSync(file) ? readJson(file) : [];
  if (!Array.isArray(entries)) throw new Error('scripts/validate-allow.json: must be a list');
  return entries.map((entry, i) => {
    for (const key of ['file', 'pattern', 'reason']) {
      if (typeof entry[key] !== 'string' || !entry[key].trim()) throw new Error(`scripts/validate-allow.json: entry ${i} has no "${key}"`);
    }
    return { ...entry, regex: new RegExp(`^(?:${entry.pattern})$`), used: false };
  });
}

/** Finds a heading such as `## [1.0.0] - 2026-12-26` or `## 1.0.0 (2026-12-26)`. */
const hasChangelogEntry = (text, version) =>
  new RegExp(`^##\\s+(?:\\[${escapeRegex(version)}\\]|v?${escapeRegex(version)}(?=$|[\\s(:]))`, 'm').test(withoutCode(text));

// ---------------------------------------------------------------- the checks

/** Runs all checks. Returns { problems: [{ check, file, reason }], notes: [text] }. */
export function validate({ root = REPO_ROOT, base, claude = false } = {}) {
  const problems = [];
  const notes = [];
  const report = (check, file, reason) => problems.push({ check: String(check), file, reason });
  const allowList = readAllowList(root);
  const allowed = (file, match) => {
    const entry = allowList.find((item) => (item.file === file || (item.file.endsWith('/') && file.startsWith(item.file))) && item.regex.test(match));
    if (entry) entry.used = true;
    return Boolean(entry);
  };
  const attempt = (check, file, action) => {
    try {
      return action();
    } catch (error) {
      report(check, file, error.message.replaceAll(`${root}/`, ''));
      return undefined;
    }
  };

  const texts = readTexts(root);
  const plugins = listPlugins(root).map((plugin) => ({
    ...plugin,
    path: `plugins/${plugin.name}`,
    manifest: existsSync(join(plugin.dir, MANIFEST)) ? attempt(4, `plugins/${plugin.name}/${MANIFEST}`, () => readManifest(plugin.dir)) : undefined,
    components: listComponents(plugin.dir),
  }));
  const byName = new Map(plugins.map((plugin) => [plugin.name, plugin]));

  checkClaude();
  checkNames();
  checkReferences();
  for (const plugin of plugins) checkMetadata(plugin);
  checkTexts();
  for (const plugin of plugins) checkChangelog(plugin);
  checkVersions();
  checkGuardCopies();
  checkLinks();
  for (const entry of allowList) if (!entry.used) notes.push(`scripts/validate-allow.json: the exception for ${entry.file} is not needed`);
  return { problems, notes };

  function checkClaude() {
    if (!claude) {
      notes.push('check 1 was skipped: run with --claude');
      return;
    }
    for (const path of ['.', ...plugins.map((plugin) => plugin.path)]) {
      const target = path === '.' ? root : join(root, path);
      const run = spawnSync('claude', ['plugin', 'validate', target, '--strict'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
      if (run.error) report(1, path, `cannot run claude: ${run.error.message}`);
      else if (run.status !== 0) {
        const output = `${run.stdout}\n${run.stderr}`.replaceAll(root, '.').split('\n').map((line) => line.trim()).filter(Boolean).join(' | ');
        report(1, path, `claude plugin validate --strict failed: ${output}`);
      }
    }
  }

  function checkNames() {
    const file = '.claude-plugin/marketplace.json';
    const marketplace = attempt(2, file, () => readMarketplace(root));
    if (!marketplace) return;
    if (![MARKETPLACE_NAME, `${MARKETPLACE_NAME}-stable`].includes(marketplace.name)) report(2, file, `name "${marketplace.name}" is not ${MARKETPLACE_NAME} or ${MARKETPLACE_NAME}-stable`);
    if (marketplace.owner?.name !== OWNER || marketplace.owner?.email) report(4, file, `owner must be ${OWNER}, without an email address`);
    const entries = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
    if (entries.length === 0) report(2, file, 'the catalog has no plugins');
    const seen = new Set();
    for (const entry of entries) {
      if (seen.has(entry.name)) report(2, file, `${entry.name} is listed twice`);
      seen.add(entry.name);
      if (!byName.has(entry.name)) report(2, file, `${entry.name} has no folder plugins/${entry.name}`);
      if (entry.source !== `./plugins/${entry.name}`) report(2, file, `source of ${entry.name} must be ./plugins/${entry.name}`);
      if ('version' in entry) report(2, file, `${entry.name} has a version here; it stands only in plugin.json`);
    }
    for (const plugin of plugins) {
      if (!seen.has(plugin.name)) report(2, file, `${plugin.path} has no catalog entry`);
      if (plugin.manifest && plugin.manifest.name !== plugin.name) report(2, `${plugin.path}/${MANIFEST}`, `name "${plugin.manifest.name}" differs from the folder ${plugin.name}`);
      for (const component of [...plugin.components.agents, ...plugin.components.skills]) {
        if (component.declared !== component.name) report(2, `${plugin.path}/${component.path}`, `frontmatter name "${component.declared}" differs from "${component.name}"`);
      }
    }
  }

  function checkReferences() {
    for (const { name, path, manifest } of plugins) {
      const file = `${path}/${MANIFEST}`;
      if (!manifest) continue;
      if (manifest.dependencies !== undefined && !Array.isArray(manifest.dependencies)) {
        report(3, file, 'dependencies must be a list');
        continue;
      }
      let complete = true;
      for (const { name: target, version: range } of dependenciesOf(manifest)) {
        const dependency = byName.get(target);
        if (!dependency) {
          complete = false;
          report(3, file, `dependency ${target} does not exist`);
        } else if (!dependency.manifest) complete = false;
        else {
          const fits = attempt(3, file, () => satisfies(dependency.manifest.version, range));
          if (fits === false) report(3, file, `${target} ${dependency.manifest.version} is outside the range ${range}`);
        }
      }
      if (complete) {
        try {
          dependencyClosure(name, root);
        } catch (error) {
          // A broken manifest further down is reported for its own plugin.
          if (/^dependency cycle/.test(error.message)) report(3, file, error.message);
        }
      }
    }
    const components = new Map(plugins.map(({ name, components: { agents, skills } }) => [name, new Set([...agents, ...skills].map((entry) => entry.name))]));
    const known = new Set([...components.values()].flatMap((names) => [...names]));
    for (const [file, text] of texts) {
      if (!/^(?:plugins|docs)\/|^[^/]+\.md$/.test(file) || /^docs\/evals\/|\/CHANGELOG\.md$/.test(file)) continue;
      text.split('\n').forEach((line, i) => {
        for (const [full, plugin, component] of line.matchAll(/(?<![\w@./-])([a-z][a-z0-9]*(?:-[a-z0-9]+)+):([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?![\w-])/g)) {
          if (components.has(plugin) ? !components.get(plugin).has(component) : known.has(component)) report(3, `${file}:${i + 1}`, `${full} does not exist`);
        }
      });
    }
  }

  function checkMetadata({ name, dir, path, manifest }) {
    for (const file of REQUIRED_FILES) if (!existsSync(join(dir, file))) report(4, `${path}/${file}`, 'required file is missing');
    if (manifest) {
      const file = `${path}/${MANIFEST}`;
      if (manifest.author?.name !== OWNER || manifest.author?.email) report(4, file, `author must be ${OWNER}, without an email address`);
      attempt(4, file, () => parseVersion(manifest.version));
    }
    const owned = (texts.get('CODEOWNERS') ?? '').split('\n').some((line) => {
      const [pattern, ...owners] = line.replace(/#.*/, '').trim().split(/\s+/);
      return pattern === `/plugins/${name}/` && owners.includes(`@${OWNER}`);
    });
    if (!owned) report(4, 'CODEOWNERS', `no line "/plugins/${name}/ @${OWNER}"`);

    const file = `${path}/catalog.json`;
    if (!existsSync(join(dir, 'catalog.json'))) return;
    const catalog = attempt(4, file, () => readCatalog(dir));
    if (catalog === undefined) return;
    const errors = catalogErrors(catalog);
    for (const error of errors) report(4, file, error);
    if (errors.length) return;
    const newest = attempt(4, 'docs/evals/records', () => newestRecords(name, root));
    if (!newest) return;
    const { lastEval } = catalog;
    const expected = newest.map((entry) => `${entry.record} (${entry.date}, ${entry.pluginVersion})`).join(' or ');
    if (!lastEval && newest.length) report(4, file, `lastEval is null, but the newest recorded result is ${expected}`);
    if (lastEval && !newest.some((entry) => entry.record === lastEval.record && entry.date === lastEval.date && entry.pluginVersion === lastEval.pluginVersion)) {
      report(4, file, `lastEval ${lastEval.record} (${lastEval.date}, ${lastEval.pluginVersion}) does not match the newest recorded result: ${expected || 'none'}`);
    }
  }

  function checkTexts() {
    for (const [file, text] of texts) {
      if (file === 'scripts/validate-allow.json') continue;
      const [, inside] = file.match(/^plugins\/[^/]+\/(.+)$/) ?? [];
      const pluginPath = inside && isPluginContent(inside) ? inside : null;
      text.split(/\r?\n/).forEach((line, i) => {
        for (const finding of lineFindings(line, { file, pluginPath })) {
          if (!allowed(file, finding.match)) report(5, `${file}:${i + 1}`, `${finding.kind}: ${show(finding)}`);
        }
      });
    }
    for (const { dir, path, manifest, components } of plugins) {
      for (const key of ['mcpServers', 'lspServers', 'monitors', 'channels']) {
        if (manifest && key in manifest) report(5, `${path}/${MANIFEST}`, `${key} is not allowed: plugins start no servers or background processes`);
      }
      for (const file of listFiles(dir)) {
        if (/^(?:\.mcp\.json|\.lsp\.json|monitors\/)/.test(file)) report(5, `${path}/${file}`, 'plugins start no servers or background processes');
        if (isPluginContent(file) && lstatSync(join(dir, file)).isSymbolicLink()) report(5, `${path}/${file}`, 'symbolic links are not copied reliably into an installed plugin');
      }
      for (const skill of components.skills) {
        const file = `${path}/${skill.path}`;
        const tools = attempt(5, file, () => unlimitedTools(readFrontmatter(skill.file).data?.['allowed-tools']));
        if (tools?.length) report(5, file, `allowed-tools must not pre-approve every call of ${tools.join(', ')}; limit it, for example Bash(git log *)`);
      }
      for (const agent of components.agents) {
        if (/^mcpServers:/m.test(readFileSync(agent.file, 'utf8').split(/^---\s*$/m)[1] ?? '')) report(5, `${path}/${agent.path}`, 'mcpServers is not allowed');
      }
    }
  }

  function checkChangelog({ path, manifest }) {
    const text = texts.get(`${path}/CHANGELOG.md`);
    if (text === undefined || typeof manifest?.version !== 'string') return;
    if (!hasChangelogEntry(text, manifest.version)) report(6, `${path}/CHANGELOG.md`, `no entry "## ${manifest.version}"`);
  }

  function checkVersions() {
    if (!base) {
      notes.push('check 7 was skipped: run with --base <ref>');
      return;
    }
    try {
      git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`]);
    } catch {
      report(7, '.', `the base "${base}" is not a commit of this repository`);
      return;
    }
    for (const { name, dir, path, manifest } of plugins) {
      if (releaseTags(name, root).length === 0) continue;
      const before = contentHashAt(base, name, root);
      if (before === null || before === contentHash(dir)) continue;
      const file = `${path}/${MANIFEST}`;
      attempt(7, file, () => {
        const old = JSON.parse(filesAt(base, name, root).get(MANIFEST)?.toString('utf8') ?? '{}').version;
        if (compareVersions(manifest?.version, old) <= 0) report(7, file, `the content changed, so the version must be higher than ${old}; it is ${manifest.version}`);
      });
    }
  }

  function checkGuardCopies() {
    for (const file of ['hooks/guard.sh', 'hooks/readonly-bash.mjs']) {
      const pair = ['architecture-review', 'sdd-engineering'].map((name) => byName.get(name)).filter(Boolean);
      const present = pair.filter(({ dir }) => existsSync(join(dir, file)));
      if (present.length === 0) continue;
      if (present.length < 2) report('D6', `${present[0].path}/${file}`, 'the other guarded plugin has no copy of this file');
      else if (!readBytes(join(present[0].dir, file)).equals(readBytes(join(present[1].dir, file)))) {
        report('D6', `${present[1].path}/${file}`, `differs from ${present[0].path}/${file}`);
      }
    }
  }

  function checkLinks() {
    for (const [file, text] of texts) {
      const [, name, inside] = file.match(/^plugins\/([^/]+)\/(.+)$/) ?? [];
      if (!name || !isPluginContent(inside)) continue;
      const pluginRoot = `plugins/${name}`;
      const isInstruction = /^(?:skills|agents|commands)\//.test(inside);
      const check = (target, place, limit, line) => {
        const path = normalize(place).replace(/\/$/, '');
        const outside = limit === '.' ? /^\.\.(?:\/|$)/.test(path) : path !== limit && !path.startsWith(`${limit}/`);
        if (!outside && existsSync(join(root, path))) return;
        if (allowed(file, target)) return;
        report('LINK', `${file}:${line}`, outside ? `${target} leads out of ${limit}` : `${target} does not exist`);
      };
      text.split('\n').forEach((line, i) => {
        for (const [target, variable, rest] of line.matchAll(/\$\{(CLAUDE_PLUGIN_ROOT|CLAUDE_SKILL_DIR)\}\/([\w./-]*[\w-])(?![\w<*{$])/g)) {
          const skill = inside.match(/^skills\/[^/]+/)?.[0];
          if (variable === 'CLAUDE_PLUGIN_ROOT') check(target, `${pluginRoot}/${rest}`, pluginRoot, i + 1);
          else if (skill) check(target, `${pluginRoot}/${skill}/${rest}`, `${pluginRoot}/${skill}`, i + 1);
        }
      });
      if (!file.endsWith('.md')) continue;
      withoutCode(text).split('\n').forEach((line, i) => {
        const links = [...line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*)?\)/g), ...line.matchAll(/^\s*\[[^\]]+\]:\s+<?([^\s>]+)/g)];
        for (const [, target] of links) {
          if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) continue;
          let path = target.replace(/[?#].*$/, '');
          try {
            path = decodeURIComponent(path);
          } catch {
            // The path is used as it is written.
          }
          // An installed skill sees only its plugin; a README is also read on GitHub.
          if (path) check(target, join(dirname(file), path), isInstruction ? pluginRoot : '.', i + 1);
        }
      });
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: { base: { type: 'string' }, claude: { type: 'boolean', default: false }, root: { type: 'string', default: REPO_ROOT } },
    });
    if (values.base === '') throw new Error('--base is empty');
    const { problems, notes } = validate({ ...values, root: realpathSync(values.root) });
    for (const note of notes) console.log(`note: ${note}`);
    for (const { check, file, reason } of problems) console.error(`[${check}] ${file}: ${reason}`);
    if (problems.length) {
      console.error(`${problems.length} problem(s)`);
      process.exitCode = 1;
    } else console.log('validate: no problems');
  } catch (error) {
    console.error(`validate: ${error.message}`);
    process.exitCode = 2;
  }
}
