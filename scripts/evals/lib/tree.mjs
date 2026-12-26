// The state of a project folder before and after a turn. This file is grading code (see gradingHash in cases.mjs).
import { cpSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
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
