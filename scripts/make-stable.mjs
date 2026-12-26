#!/usr/bin/env node
// Turns the checked-out tree into the stable channel: the catalog gets the suffix -stable, and every dependency range
// becomes the exact version in the tree, because a range would pull a newer release tag.
// Usage: node scripts/make-stable.mjs [--root <repo>]
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { MANIFEST, REPO_ROOT, listPlugins, parseVersion, readManifest } from './lib/plugins.mjs';

const print = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** Text of a manifest with exact dependency versions. Text without dependencies is returned as it is. */
export function pinManifest(text, versions) {
  const manifest = JSON.parse(text);
  if (!manifest.dependencies?.length) return text;
  manifest.dependencies = manifest.dependencies.map((entry) => {
    const dependency = typeof entry === 'string' ? { name: entry } : entry;
    if (!versions[dependency.name]) throw new Error(`${manifest.name}: dependency ${dependency.name} is not in plugins/`);
    return { ...dependency, version: versions[dependency.name] };
  });
  return print(manifest);
}

export function treeVersions(root) {
  return Object.fromEntries(
    listPlugins(root).map(({ name, dir }) => {
      const { version } = readManifest(dir);
      parseVersion(version);
      return [name, version];
    }),
  );
}

export function makeStable(root = REPO_ROOT) {
  const versions = treeVersions(root);
  // Everything is computed before the first write, so an error leaves the tree as it was.
  const writes = listPlugins(root).map(({ dir }) => {
    const file = join(dir, MANIFEST);
    return [file, pinManifest(readFileSync(file, 'utf8'), versions)];
  });
  const file = join(root, '.claude-plugin/marketplace.json');
  const text = readFileSync(file, 'utf8');
  const marketplace = JSON.parse(text);
  if (!marketplace.name.endsWith('-stable')) {
    marketplace.name += '-stable';
    writes.push([file, print(marketplace)]);
  }
  for (const [path, content] of writes) if (readFileSync(path, 'utf8') !== content) writeFileSync(path, content);
  return { name: marketplace.name, versions };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { root: { type: 'string', default: REPO_ROOT } } });
    const { name, versions } = makeStable(values.root);
    console.log(`${name}: ${Object.entries(versions).map(([plugin, version]) => `${plugin} ${version}`).join(', ')}`);
  } catch (error) {
    console.error(`make-stable: ${error.message}`);
    process.exitCode = 1;
  }
}
