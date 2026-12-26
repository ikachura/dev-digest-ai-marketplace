// Builds a small, correct marketplace in a temporary Git repository, so that a test can break exactly one thing.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const URL = 'https://github.com/ikachura/dev-digest-ai-marketplace';

export const VALID_CATALOG = {
  schemaVersion: 1,
  status: 'experimental',
  supportChannel: { label: 'GitHub Issues', url: `${URL}/issues` },
  networkAccess: { used: false, details: 'The plugin does not use the network.' },
  secrets: [],
  lastEval: null,
  deprecation: null,
};

const DEPENDENCIES = {
  'engineering-paved-path': [],
  'research-tools': [],
  'architecture-review': ['engineering-paved-path'],
  'sdd-engineering': ['engineering-paved-path', 'research-tools', 'architecture-review'],
};
export const PLUGIN_NAMES = Object.keys(DEPENDENCIES);

const agent = (name, body) => `---\nname: ${name}\ndescription: Use when a test needs ${name}.\ntools: Read, Grep\n---\n\n${body}\n`;
const skill = (name, body) => `---\nname: ${name}\ndescription: Use when a test needs ${name}.\n---\n\n${body}\n`;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

function files() {
  const result = {
    '.gitignore': 'node_modules/\n',
    'README.md': '# Marketplace\n',
    'scripts/validate-allow.json': '[]\n',
    'plugins/engineering-paved-path/skills/zod/SKILL.md': skill('zod', 'See [rules](references/rules.md#one).'),
    'plugins/engineering-paved-path/skills/zod/references/rules.md': '# Rules\n\nBack to [the skill](../SKILL.md).\n',
    'plugins/research-tools/agents/researcher.md': agent('researcher', 'Answer with sources.'),
    'plugins/architecture-review/agents/architecture-reviewer.md': agent('architecture-reviewer', 'Load `engineering-paved-path:zod`.'),
    'plugins/architecture-review/hooks/guard.sh': '#!/bin/sh\nexit 0\n',
    'plugins/sdd-engineering/hooks/guard.sh': '#!/bin/sh\nexit 0\n',
    'plugins/sdd-engineering/agents/spec-creator.md': agent('spec-creator', 'Ask `research-tools:researcher` for facts.'),
    'plugins/sdd-engineering/skills/run-plan/SKILL.md': skill('run-plan', 'Start `architecture-review:architecture-reviewer`. Run `sh ${CLAUDE_SKILL_DIR}/run.sh`.'),
    'plugins/sdd-engineering/skills/run-plan/run.sh': '#!/bin/sh\n',
  };
  for (const [name, dependencies] of Object.entries(DEPENDENCIES)) {
    const at = `plugins/${name}`;
    result[`${at}/README.md`] = `# ${name}\n\nExtracted from DevDigest.\n`;
    result[`${at}/CHANGELOG.md`] = '# Changelog\n\n## [1.0.0] - 2026-12-26\n\n- First version.\n';
    result[`${at}/COMPATIBILITY.md`] = '# Compatibility\n\nTested with Claude Code 2.1.352.\n';
    result[`${at}/catalog.json`] = json(VALID_CATALOG);
    result[`${at}/.claude-plugin/plugin.json`] = json({
      name,
      version: '1.0.0',
      description: `Test copy of ${name}.`,
      author: { name: 'ikachura' },
      homepage: URL,
      repository: URL,
      license: 'MIT',
      keywords: ['test'],
      ...(dependencies.length && { dependencies: dependencies.map((entry) => ({ name: entry, version: '^1.0.0' })) }),
    });
  }
  return result;
}

/** Creates the repository. `t` is the test context; the folder is removed when the test ends. */
export function goodRepo(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'good repo ')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = {
    root,
    path: (file) => join(root, file),
    read: (file) => readFileSync(join(root, file), 'utf8'),
    write(file, text) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    },
    append: (file, text) => repo.write(file, repo.read(file) + text),
    replace(file, from, to) {
      const text = repo.read(file);
      if (!text.includes(from)) throw new Error(`${file} does not contain ${from}`);
      repo.write(file, text.replace(from, to));
    },
    editJson(file, edit) {
      const value = JSON.parse(repo.read(file));
      edit(value);
      repo.write(file, json(value));
    },
    remove: (file) => rmSync(join(root, file), { recursive: true }),
    git: (...args) =>
      execFileSync(
        'git',
        ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ).trim(),
    commit(message = 'change') {
      repo.git('add', '-A');
      repo.git('commit', '--quiet', '-m', message);
      return repo.git('rev-parse', 'HEAD');
    },
    /** Tags the four plugins like a release. */
    release(version = '1.0.0') {
      for (const name of PLUGIN_NAMES) repo.git('tag', `${name}--v${version}`);
    },
  };
  for (const [file, text] of Object.entries(files())) repo.write(file, text);
  for (const file of ['CODEOWNERS', '.claude-plugin/marketplace.json']) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(REPO, file), join(root, file));
  }
  repo.git('init', '--quiet', '--initial-branch=main');
  repo.commit('good repository');
  return repo;
}
