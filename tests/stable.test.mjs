import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from '../scripts/lib/plugins.mjs';
import { validate } from '../scripts/validate.mjs';
import { goodRepo } from './helpers/good-repo.mjs';

const run = (script, repo) => spawnSync(process.execPath, [join(REPO_ROOT, 'scripts', script), '--root', repo.root], { encoding: 'utf8' });
const manifest = (name) => `plugins/${name}/.claude-plugin/plugin.json`;

function stableRepo(t) {
  const repo = goodRepo(t);
  repo.release();
  const made = run('make-stable.mjs', repo);
  assert.equal(made.status, 0, made.stderr);
  return repo;
}

function refuses(repo, expected) {
  const result = run('check-stable.mjs', repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, expected);
}

test('make-stable gives exact versions and a catalog that check-stable and validate accept', (t) => {
  const repo = stableRepo(t);
  assert.equal(JSON.parse(repo.read('.claude-plugin/marketplace.json')).name, 'dev-digest-ai-marketplace-stable');
  assert.deepEqual(JSON.parse(repo.read(manifest('sdd-engineering'))).dependencies.map(({ version }) => version), ['1.0.0', '1.0.0', '1.0.0']);
  assert.equal(repo.git('status', '--porcelain').split('\n').length, 3, 'catalog and the two manifests with dependencies');
  assert.equal(run('check-stable.mjs', repo).status, 0);
  assert.deepEqual(validate({ root: repo.root }).problems, []);
});

test('make-stable a second time changes nothing', (t) => {
  const repo = stableRepo(t);
  repo.commit();
  assert.equal(run('make-stable.mjs', repo).status, 0);
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('check-stable refuses one more changed byte', (t) => {
  const repo = stableRepo(t);
  repo.append('plugins/research-tools/agents/researcher.md', ' ');
  refuses(repo, /researcher\.md: differs from research-tools--v1\.0\.0/);
});

test('check-stable refuses another change in a manifest with dependencies', (t) => {
  const repo = stableRepo(t);
  repo.editJson(manifest('sdd-engineering'), (value) => { value.description = 'Changed.'; });
  refuses(repo, /plugin\.json: differs/);
});

test('check-stable refuses ranges, an added file and a removed file', (t) => {
  const repo = stableRepo(t);
  repo.replace(manifest('architecture-review'), '"version": "1.0.0"\n    }', '"version": "^1.0.0"\n    }');
  repo.write('plugins/research-tools/new.md', 'New.\n');
  repo.remove('plugins/engineering-paved-path/skills/zod/references/rules.md');
  refuses(repo, /architecture-review.*differs/);
  refuses(repo, /new\.md: is not in/);
  refuses(repo, /rules\.md: is missing/);
});

test('check-stable refuses the normal catalog and a version without a release tag', (t) => {
  const repo = goodRepo(t);
  refuses(repo, /no suffix -stable/);
  refuses(repo, /release tag sdd-engineering--v1\.0\.0 does not exist/);
});
