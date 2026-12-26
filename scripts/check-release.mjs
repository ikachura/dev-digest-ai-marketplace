#!/usr/bin/env node
// Refuses the release of a plugin whose evals did not pass on exactly the content of the current commit (AC-55).
// Usage: node scripts/check-release.mjs <plugin>
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, contentHash, contentHashAt, git, releaseTag } from './lib/plugins.mjs';
import { releaseProblems } from './evals/lib/records.mjs';
import { UsageError, dirtyFiles } from './evals/lib/util.mjs';

export function checkRelease(name, { root = REPO_ROOT, log = console.log } = {}) {
  // The tag names a commit, so what is checked here must be what is committed. Nothing is excepted.
  const dirty = dirtyFiles(root, []);
  if (dirty.length) throw new UsageError(`commit these files first: ${dirty.slice(0, 5).join(', ')}`);
  const { version, cases, problems, notes } = releaseProblems(root, name);
  const tag = releaseTag(name, version);
  if (git(root, ['tag', '--list', tag]).trim() && contentHashAt(tag, name, root) !== contentHash(join(root, 'plugins', name))) {
    problems.push(`${tag} exists with other content, so this content needs a new version`);
  }
  for (const note of notes) log(`note: ${note}`);
  for (const problem of problems) log(`refused: ${problem}`);
  if (!problems.length) log(`${name} ${version} may be released: ${cases.length} cases passed on this content (${cases.join(', ')})`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new UsageError('Usage: node scripts/check-release.mjs <plugin>');
    process.exitCode = checkRelease(process.argv[2]);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
