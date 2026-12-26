import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  REPO_ROOT, contentHash, contentHashAt, dependencyClosure, listPlugins, readFrontmatter, satisfies,
} from '../scripts/lib/plugins.mjs';
import { catalogErrors, lineFindings, schemaErrors, unlimitedTools, validate } from '../scripts/validate.mjs';
import { VALID_CATALOG, goodRepo } from './helpers/good-repo.mjs';

const hasClaude = !spawnSync('claude', ['--version']).error;
const SDD = 'plugins/sdd-engineering';
const AGENT = `${SDD}/agents/spec-creator.md`;
const MANIFEST = `${SDD}/.claude-plugin/plugin.json`;
// Built from parts, so that this file does not contain what the validator looks for.
const HOME = ['', 'Users', 'ivanna', 'work'].join('/');
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const CYRILLIC = String.fromCodePoint(0x43f, 0x43b, 0x430, 0x43d);

const lines = ({ problems }) => problems.map(({ check, file, reason }) => `[${check}] ${file}: ${reason}`);

/** Breaks a good repository and expects problems of exactly one check, one of them with the given text. */
function fails(name, check, breakIt, expected, options = {}) {
  test(name, options.test ?? {}, (t) => {
    const repo = goodRepo(t);
    const args = { root: repo.root, ...breakIt(repo) };
    const result = validate(args);
    const checks = [...new Set(result.problems.map((problem) => problem.check))];
    assert.deepEqual(checks, [String(check)], lines(result).join('\n'));
    assert.match(lines(result).join('\n'), expected);
  });
}

describe('good repository', () => {
  test('passes every check', (t) => {
    const repo = goodRepo(t);
    assert.deepEqual(lines(validate({ root: repo.root, base: 'HEAD' })), []);
  });

  test('passes claude plugin validate --strict', { skip: !hasClaude && 'claude is not installed' }, (t) => {
    const repo = goodRepo(t);
    assert.deepEqual(lines(validate({ root: repo.root, claude: true })), []);
  });

  test('command line: exit code 0, 1 with a numbered line, 2 for a wrong option', (t) => {
    const repo = goodRepo(t);
    const run = (...args) => spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/validate.mjs'), '--root', repo.root, ...args], { encoding: 'utf8' });
    assert.equal(run().status, 0);
    assert.equal(run('--base', '').status, 2);
    repo.remove(`${SDD}/README.md`);
    const broken = run();
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /^\[4\] plugins\/sdd-engineering\/README\.md: required file is missing$/m);
  });
});

describe('check 1: claude plugin validate', () => {
  const skip = { test: { skip: !hasClaude && 'claude is not installed' } };
  fails('unknown manifest key', 1, (repo) => {
    repo.editJson(MANIFEST, (manifest) => { manifest.unknownKey = true; });
    return { claude: true };
  }, /unknownKey/, skip);
});

describe('check 2: names', () => {
  fails('manifest name differs from the folder', 2, (repo) => repo.editJson('plugins/research-tools/.claude-plugin/plugin.json', (m) => { m.name = 'research'; }), /name "research" differs/);
  fails('plugin without a catalog entry', 2, (repo) => repo.editJson('.claude-plugin/marketplace.json', (m) => { m.plugins.pop(); }), /sdd-engineering has no catalog entry/);
  fails('catalog entry with another source', 2, (repo) => repo.editJson('.claude-plugin/marketplace.json', (m) => { m.plugins[0].source = './plugins/other'; }), /source of engineering-paved-path/);
  fails('version in the catalog', 2, (repo) => repo.editJson('.claude-plugin/marketplace.json', (m) => { m.plugins[0].version = '1.0.0'; }), /has a version here/);
  fails('agent name differs from its file', 2, (repo) => repo.replace(AGENT, 'name: spec-creator', 'name: spec-writer'), /"spec-writer" differs/);
});

describe('check 3: references', () => {
  fails('unknown dependency', 3, (repo) => repo.editJson(MANIFEST, (m) => { m.dependencies.push({ name: 'missing', version: '^1.0.0' }); }), /dependency missing does not exist/);
  fails('version outside the range', 3, (repo) => repo.editJson(MANIFEST, (m) => { m.dependencies[0].version = '^2.0.0'; }), /1\.0\.0 is outside the range \^2\.0\.0/);
  fails('range of an unsupported kind', 3, (repo) => repo.editJson(MANIFEST, (m) => { m.dependencies[0].version = '>=1.0.0'; }), /not a version/);
  fails('dependency cycle', 3, (repo) => repo.editJson('plugins/research-tools/.claude-plugin/plugin.json', (m) => { m.dependencies = [{ name: 'sdd-engineering', version: '^1.0.0' }]; }), /dependency cycle/);
  fails('full name of an agent that does not exist', 3, (repo) => repo.append(AGENT, 'Ask `research-tools:explorer`.\n'), /spec-creator\.md:8: research-tools:explorer does not exist/);
  fails('misspelled plugin in a full name', 3, (repo) => repo.append(AGENT, 'Ask `research-tool:researcher`.\n'), /research-tool:researcher does not exist/);
});

describe('check 4: files and metadata', () => {
  const CATALOG = `${SDD}/catalog.json`;
  const RECORD = 'docs/evals/records/2026-12-27-1.0.0.json';
  const record = (date, version, uses = ['architecture-review']) => JSON.stringify({ date, plugins: { 'architecture-review': { version }, 'engineering-paved-path': { version }, 'sdd-engineering': { version } }, cases: [{ id: 'x', uses, runs: [{ verdict: 'fail' }] }] });
  const lastEval = { date: '2026-12-27', pluginVersion: '1.0.0', record: RECORD };
  const setEval = (repo, name, value) => repo.editJson(`plugins/${name}/catalog.json`, (c) => { c.lastEval = value; });

  for (const file of ['CHANGELOG.md', 'COMPATIBILITY.md', 'catalog.json', '.claude-plugin/plugin.json']) {
    test(`missing ${file}`, (t) => {
      const repo = goodRepo(t);
      repo.remove(`${SDD}/${file}`);
      assert.ok(lines(validate({ root: repo.root })).includes(`[4] ${SDD}/${file}: required file is missing`));
    });
  }
  fails('owner with an email address', 4, (repo) => repo.editJson(MANIFEST, (m) => { m.author.email = 'a@example.com'; }), /without an email/);
  fails('no line in CODEOWNERS', 4, (repo) => repo.replace('CODEOWNERS', '/plugins/sdd-engineering/ @ikachura', ''), /no line "\/plugins\/sdd-engineering\//);
  fails('invalid status', 4, (repo) => repo.editJson(CATALOG, (c) => { c.status = 'beta'; }), /status must be one of/);
  fails('last eval without a record', 4, (repo) => setEval(repo, 'sdd-engineering', lastEval), /does not match the newest recorded result: none/);
  fails('null although a record used the plugin as a dependency', 4, (repo) => {
    repo.write(RECORD, record('2026-12-27', '1.0.0'));
    setEval(repo, 'architecture-review', lastEval);
  }, /engineering-paved-path\/catalog\.json: lastEval is null/);
  fails('last eval that is not the newest', 4, (repo) => {
    repo.write(RECORD, record('2026-12-27', '1.0.0', ['engineering-paved-path']));
    repo.write('docs/evals/records/2026-12-28-1.1.0.json', record('2026-12-28', '1.1.0', ['engineering-paved-path']));
    setEval(repo, 'engineering-paved-path', lastEval);
  }, /newest recorded result: docs\/evals\/records\/2026-12-28-1\.1\.0\.json/);
  test('last eval that matches the records passes', (t) => {
    const repo = goodRepo(t);
    repo.write(RECORD, record('2026-12-27', '1.0.0'));
    for (const name of ['architecture-review', 'engineering-paved-path']) setEval(repo, name, lastEval);
    assert.deepEqual(lines(validate({ root: repo.root })), []);
  });
});

describe('check 5: forbidden text', () => {
  fails('DevDigest tie', 5, (repo) => repo.append(AGENT, 'Run scripts/dev.sh first.\n'), /DevDigest tie: scripts\/dev\.sh/);
  fails('home path anywhere in the repository', 5, (repo) => repo.write('docs/NOTES.md', `Open ${HOME}.\n`), /docs\/NOTES\.md:1: home path/);
  fails('secret, which is not repeated in the log', 5, (repo) => repo.write('scripts/x.mjs', `const t = '${TOKEN}';\n`), /likely secret: ghp_a1… \(40 characters\)/);
  fails('Cyrillic text', 5, (repo) => repo.append('README.md', `${CYRILLIC}\n`), /Cyrillic text/);
  fails('MCP server', 5, (repo) => repo.write(`${SDD}/.mcp.json`, '{"mcpServers":{}}\n'), /no servers or background processes/);
  fails('symbolic link', 5, (repo) => symlinkSync('README.md', repo.path(`${SDD}/LINK.md`)), /symbolic links/);

  fails('skill that pre-approves every Bash and Write call', 5, (repo) => repo.replace(`${SDD}/skills/run-plan/SKILL.md`, 'name: run-plan', 'name: run-plan\nallowed-tools: Read, Write, Bash'), /every call of Write, Bash/);
  test('tools without a limit in allowed-tools', () => {
    for (const [value, expected] of [
      [undefined, []], ['Read, Grep', []], ['Bash(node ${CLAUDE_SKILL_DIR}/x.mjs *), Read', []], [['Bash(git log *)', 'Edit(docs/**)'], []],
      ['Read Edit', ['Edit']], [['Read', 'Bash'], ['Bash']], ['Bash(*)', ['Bash']], ['Bash(git log *), Bash', ['Bash']],
    ]) assert.deepEqual(unlimitedTools(value), expected, String(value));
  });

  test('Cyrillic text in eval inputs, lockfile checksums and ignored folders pass', (t) => {
    const repo = goodRepo(t);
    repo.write(`${SDD}/evals/spec-flow/turn-1.md`, `${CYRILLIC}\n`);
    repo.write('site/package-lock.json', `{"integrity": "sha512-sk-${'aB3'.repeat(28)}=="}\n`);
    repo.write('site/node_modules/x/index.js', `// ${HOME} ${TOKEN}\n`);
    assert.deepEqual(lines(validate({ root: repo.root })), []);
  });

  test('an exception covers one finding in one file and is reported when it is not needed', (t) => {
    const repo = goodRepo(t);
    repo.append(AGENT, 'Run scripts/dev.sh first.\n');
    const allow = (file, pattern) => repo.write('scripts/validate-allow.json', JSON.stringify([{ file, pattern, reason: 'test' }]));
    allow(AGENT, 'scripts/dev\\.sh');
    assert.deepEqual(lines(validate({ root: repo.root })), []);
    allow(AGENT, 'scripts/');
    const partial = validate({ root: repo.root });
    assert.equal(partial.problems.length, 1, 'a pattern must match the whole finding');
    assert.match(partial.notes.join('\n'), /is not needed/);
    allow('README.md', '.*');
    assert.equal(validate({ root: repo.root }).problems.length, 1);
  });

  test('single lines', () => {
    const inPlugin = { file: AGENT, pluginPath: 'agents/spec-creator.md' };
    const kinds = (line, place = inPlugin) => lineFindings(line, place).map(({ kind }) => kind);
    for (const line of ['the DevDigest API', 'mcp__devdigest__get_findings', '@devdigest/shared', '`server/src/modules`', 'cd ./client/src', '.agents/skills/zod']) {
      assert.ok(kinds(line).includes('DevDigest tie'), line);
    }
    for (const line of [
      'claude plugin install sdd-engineering@dev-digest-ai-marketplace', 'https://github.com/ikachura/dev-digest/blob/main/.agents/skills/zod',
      'see /app/server/src/x.ts', 'read the project AGENTS.md', 'password: z.string().min(8, "at least 8 characters")',
      'token: "your-api-token-goes-here-please"', '/Users/<name>/project', '/home/user/project', 'href="/home/settings"', 'https://example.com/home/page/one',
    ]) assert.deepEqual(kinds(line), [], line);
    const readme = { file: `${SDD}/README.md`, pluginPath: 'README.md' };
    assert.deepEqual(kinds('Extracted from DevDigest.', readme), []);
    assert.deepEqual(kinds('Uses @devdigest/shared.', readme), ['DevDigest tie']);
    assert.deepEqual(kinds(`api_key = "${'a1B2c3'.repeat(5)}"`), ['likely secret']);
    assert.deepEqual(kinds(`-Users-${'ivanna'}-work`), ['home path']);
    assert.deepEqual(kinds('scripts/dev.sh', { file: 'docs/x.md', pluginPath: null }), []);
  });
});

describe('check 6: changelog', () => {
  fails('no entry for the version', 6, (repo) => repo.replace(`${SDD}/CHANGELOG.md`, '[1.0.0]', '[0.9.0]'), /no entry "## 1\.0\.0"/);
  fails('entry of a pre-release only', 6, (repo) => repo.replace(`${SDD}/CHANGELOG.md`, '[1.0.0]', '1.0.0-rc1'), /no entry/);
});

describe('check 7: version of changed content', () => {
  const change = (repo) => repo.append(AGENT, 'A new rule.\n');
  const bump = (repo, version) => {
    repo.editJson(MANIFEST, (m) => { m.version = version; });
    repo.append(`${SDD}/CHANGELOG.md`, `\n## [${version}] - 2026-12-27\n`);
  };

  fails('changed content with the same version', 7, (repo) => {
    repo.release();
    change(repo);
    repo.commit();
    return { base: 'HEAD^1' };
  }, /must be higher than 1\.0\.0; it is 1\.0\.0/);
  fails('a new file that is not committed yet', 7, (repo) => {
    repo.release();
    repo.write(`${SDD}/skills/run-plan/new.md`, 'New.\n');
    return { base: 'HEAD' };
  }, /must be higher/);
  fails('lower version', 7, (repo) => {
    repo.release();
    repo.editJson(MANIFEST, (m) => { m.version = '0.9.0'; });
    repo.replace(`${SDD}/CHANGELOG.md`, '[1.0.0]', '[0.9.0]');
    return { base: 'HEAD' };
  }, /it is 0\.9\.0/);
  fails('unknown base', 7, () => ({ base: '0'.repeat(40) }), /is not a commit/);

  const passes = (name, edit) => test(name, (t) => {
    const repo = goodRepo(t);
    edit(repo);
    repo.commit();
    assert.deepEqual(lines(validate({ root: repo.root, base: 'HEAD^1' })), []);
  });
  passes('a higher version passes', (repo) => { repo.release(); change(repo); bump(repo, '1.0.1'); });
  passes('1.10.0 is higher than 1.9.0', (repo) => { bump(repo, '1.9.0'); repo.commit(); repo.release(); change(repo); bump(repo, '1.10.0'); });
  passes('no release tag yet passes', change);
  passes('catalog.json alone passes', (repo) => { repo.release(); repo.editJson(`${SDD}/catalog.json`, (c) => { c.status = 'approved'; }); });
  passes('evals/ alone passes', (repo) => { repo.release(); repo.write(`${SDD}/evals/x/case.json`, '{}\n'); });
});

describe('additional checks', () => {
  fails('different guard copies', 'D6', (repo) => repo.append(`${SDD}/hooks/guard.sh`, '# changed\n'), /differs from plugins\/architecture-review\/hooks\/guard\.sh/);
  fails('missing guard copy', 'D6', (repo) => repo.remove(`${SDD}/hooks/guard.sh`), /has no copy/);
  fails('broken link', 'LINK', (repo) => repo.append(`${SDD}/skills/run-plan/SKILL.md`, 'See [x](missing.md).\n'), /missing\.md does not exist/);
  fails('link out of the plugin', 'LINK', (repo) => repo.append(`${SDD}/skills/run-plan/SKILL.md`, 'See [x](../../../../README.md).\n'), /leads out of plugins\/sdd-engineering/);
  fails('missing script behind a plugin variable', 'LINK', (repo) => repo.append(`${SDD}/skills/run-plan/SKILL.md`, 'Run ${CLAUDE_SKILL_DIR}/gone.sh.\n'), /gone\.sh does not exist/);
  test('links in code and links of a README to the repository pass', (t) => {
    const repo = goodRepo(t);
    repo.append(`${SDD}/skills/run-plan/SKILL.md`, '`[x](a.md)`\n\n```md\n[x](b.md)\n```\n');
    repo.append(`${SDD}/README.md`, 'See [all plugins](../../README.md).\n');
    assert.deepEqual(lines(validate({ root: repo.root })), []);
  });
});

describe('catalog.json contract', () => {
  // The contract of SPEC-04, written out here on purpose: a change of the schema file must be a decision.
  const text = { type: 'string', minLength: 1 };
  const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
  const orNull = (schema) => ({ oneOf: [{ type: 'null' }, schema] });
  const CONTRACT = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    ...object({
      schemaVersion: { const: 1 },
      status: { enum: ['experimental', 'approved', 'deprecated'] },
      supportChannel: object({ label: text, url: { type: 'string', pattern: '^https://' } }),
      networkAccess: object({ used: { type: 'boolean' }, details: text }),
      secrets: { type: 'array', items: object({ name: text, purpose: text, required: { type: 'boolean' } }) },
      lastEval: orNull(object({
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        pluginVersion: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' },
        record: { type: 'string', pattern: '^docs/evals/records/[a-z0-9.-]+\\.json$' },
      })),
      deprecation: orNull(object({ notice: text, replacement: { type: ['string', 'null'] } })),
    }),
  };
  const schema = JSON.parse(readFileSync(join(REPO_ROOT, 'docs/catalog.schema.json'), 'utf8'));
  const EVAL = { date: '2026-12-27', pluginVersion: '1.0.0', record: 'docs/evals/records/2026-12-27-1.0.0.json' };

  test('the schema file equals the contract', () => assert.deepEqual(schema, CONTRACT));

  const valid = {
    minimal: VALID_CATALOG,
    complete: { ...VALID_CATALOG, status: 'approved', secrets: [{ name: 'KEY', purpose: 'Access.', required: false }], lastEval: EVAL },
    deprecated: { ...VALID_CATALOG, status: 'deprecated', deprecation: { notice: 'Retired.', replacement: null } },
  };
  const { secrets, ...withoutSecrets } = VALID_CATALOG;
  const invalid = {
    'missing key': withoutSecrets,
    'unknown key at the top': { ...VALID_CATALOG, extra: 1 },
    'unknown nested key': { ...VALID_CATALOG, networkAccess: { ...VALID_CATALOG.networkAccess, extra: 1 } },
    'unknown status': { ...VALID_CATALOG, status: 'beta' },
    'http support address': { ...VALID_CATALOG, supportChannel: { label: 'x', url: 'http://example.com' } },
    'record outside its folder': { ...VALID_CATALOG, lastEval: { ...EVAL, record: '../x.json' } },
    'secret as plain text': { ...VALID_CATALOG, secrets: ['KEY'] },
  };
  for (const [name, catalog] of Object.entries(valid)) {
    test(`valid: ${name}`, () => {
      assert.deepEqual(schemaErrors(catalog, schema), []);
      assert.deepEqual(catalogErrors(catalog), []);
    });
  }
  for (const [name, catalog] of Object.entries(invalid)) {
    test(`invalid: ${name}`, () => {
      assert.notDeepEqual(schemaErrors(catalog, schema), []);
      assert.notDeepEqual(catalogErrors(catalog), []);
    });
  }
  test('rules beyond the schema', () => {
    assert.notDeepEqual(catalogErrors({ ...VALID_CATALOG, status: 'deprecated' }), []);
    assert.notDeepEqual(catalogErrors({ ...valid.deprecated, status: 'approved' }), []);
    assert.notDeepEqual(catalogErrors({ ...VALID_CATALOG, lastEval: { ...EVAL, date: '2026-02-30' } }), []);
  });
});

describe('library', () => {
  test('satisfies supports x.y.z and ^x.y.z', () => {
    for (const [version, range, expected] of [
      ['1.0.0', '1.0.0', true], ['1.0.1', '1.0.0', false], ['1.0.0', '^1.0.0', true], ['1.10.0', '^1.9.0', true], ['2.0.0', '^1.0.0', false],
      ['1.0.0', '^1.0.1', false], ['0.2.5', '^0.2.1', true], ['0.3.0', '^0.2.1', false], ['0.0.4', '^0.0.3', false],
    ]) assert.equal(satisfies(version, range), expected, `${version} ${range}`);
    for (const range of ['~1.0.0', '>=1.0.0', '*', '1.x', undefined]) assert.throws(() => satisfies('1.0.0', range));
  });

  test('content hash: same on disk and at a ref, without catalog.json and evals/', (t) => {
    const repo = goodRepo(t);
    const { dir } = listPlugins(repo.root).find(({ name }) => name === 'sdd-engineering');
    const before = contentHash(dir);
    assert.match(before, /^[0-9a-f]{64}$/);
    assert.equal(contentHashAt('HEAD', 'sdd-engineering', repo.root), before);
    assert.equal(contentHashAt('HEAD', 'missing', repo.root), null);
    assert.throws(() => contentHashAt('missing', 'sdd-engineering', repo.root));
    repo.append(`${SDD}/catalog.json`, '\n');
    repo.write(`${SDD}/evals/x/case.json`, '{}');
    repo.write(`${SDD}/node_modules/x.js`, '');
    assert.equal(contentHash(dir), before);
    repo.write(`${SDD}/skills/run-plan/evals/x.md`, 'content');
    assert.notEqual(contentHash(dir), before);
  });

  test('dependency closure has indirect dependencies, dependencies first', (t) => {
    const repo = goodRepo(t);
    repo.editJson(MANIFEST, (m) => { m.dependencies = [{ name: 'architecture-review', version: '^1.0.0' }]; });
    assert.deepEqual(dependencyClosure('sdd-engineering', repo.root), ['engineering-paved-path', 'architecture-review']);
    assert.deepEqual(dependencyClosure('research-tools', repo.root), []);
  });

  test('frontmatter subset', (t) => {
    const repo = goodRepo(t);
    repo.write('a.md', '---\nname: x # note\nquoted: "a: \\"b\\""\nsingle: \'it\'\'s\'\nfolded: >-\n  one\n  two\nliteral: |\n  one\n  two\ntools: [Read, "Bash(a, b)"]\nlist:\n  - one\n  - two\nflag: false\nmetadata:\n  tags: a\n---\nBody\n');
    assert.deepEqual(readFrontmatter(repo.path('a.md')), {
      data: { name: 'x', quoted: 'a: "b"', single: "it's", folded: 'one two', literal: 'one\ntwo', tools: ['Read', 'Bash(a, b)'], list: ['one', 'two'], flag: false, metadata: '  tags: a' },
      body: 'Body\n',
    });
    repo.write('b.md', 'No frontmatter\n');
    assert.equal(readFrontmatter(repo.path('b.md')).data, null);
  });
});
