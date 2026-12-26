#!/usr/bin/env node
// Proves that the tree is a correct stable channel: the content of every plugin equals its release tag byte for byte,
// except for the exact dependency versions that make-stable.mjs writes into the manifest.
// Usage: node scripts/check-stable.mjs [--root <repo>]
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  MANIFEST, REPO_ROOT, filesAt, isPluginContent, listFiles, listPlugins, readBytes, readMarketplace, releaseTag, releaseTags,
} from './lib/plugins.mjs';
import { pinManifest, treeVersions } from './make-stable.mjs';

/** Problems as text lines; an empty list means that the tree is a correct stable channel. */
export function checkStable(root = REPO_ROOT) {
  const problems = [];
  const marketplace = readMarketplace(root);
  if (!marketplace.name.endsWith('-stable')) problems.push(`.claude-plugin/marketplace.json: name "${marketplace.name}" has no suffix -stable`);
  const plugins = listPlugins(root);
  if (plugins.length === 0) problems.push('plugins/: no plugin found');
  const versions = treeVersions(root);
  for (const { name, dir } of plugins) {
    const tag = releaseTag(name, versions[name]);
    if (!releaseTags(name, root).includes(tag)) {
      problems.push(`plugins/${name}: release tag ${tag} does not exist`);
      continue;
    }
    const expected = new Map([...filesAt(`refs/tags/${tag}`, name, root)].filter(([path]) => isPluginContent(path)));
    if (expected.has(MANIFEST)) expected.set(MANIFEST, Buffer.from(pinManifest(expected.get(MANIFEST).toString('utf8'), versions)));
    const actual = new Set(listFiles(dir).filter(isPluginContent));
    for (const path of actual) {
      if (!expected.has(path)) problems.push(`plugins/${name}/${path}: is not in ${tag}`);
      else if (!expected.get(path).equals(readBytes(join(dir, path)))) problems.push(`plugins/${name}/${path}: differs from ${tag}`);
    }
    for (const path of expected.keys()) if (!actual.has(path)) problems.push(`plugins/${name}/${path}: is missing, ${tag} has it`);
  }
  return problems;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { root: { type: 'string', default: REPO_ROOT } } });
    const problems = checkStable(values.root);
    for (const problem of problems) console.error(problem);
    if (problems.length) process.exitCode = 1;
    else console.log('stable: every plugin equals its release tag, except for the dependency versions');
  } catch (error) {
    console.error(`check-stable: ${error.message}`);
    process.exitCode = 1;
  }
}
