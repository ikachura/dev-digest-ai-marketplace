// Turns a stored run into a verdict, without a model. This file is grading code (see gradingHash in cases.mjs).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { gradeChecks } from './checks.mjs';
import { parseRun } from './stream.mjs';
import { copyTree, readTree } from './tree.mjs';
import { UsageError, round } from './util.mjs';

export const turnFile = (runDir, number, kind) => join(runDir, `turn-${number}.${kind}`);
export const treeDir = (runDir, number) => join(runDir, 'files', `turn-${number}`);

/** Reads a stored run. */
export function loadRun(runDir) {
  const meta = JSON.parse(readFileSync(join(runDir, 'meta.json'), 'utf8'));
  const run = parseRun(
    meta.turns.map(({ prompt, timedOut, exitCode }, i) => ({
      prompt,
      killed: timedOut || exitCode === null,
      text: readFileSync(turnFile(runDir, i + 1, 'jsonl'), 'utf8'),
      stderr: readFileSync(turnFile(runDir, i + 1, 'err'), 'utf8'),
    })),
  );
  return { ...run, meta, durationMs: meta.turns.reduce((total, turn) => total + turn.durationMs, 0) };
}

/** Runs the command of a check: on a copy of the project, or in the project itself when it is an installed one. */
export function commandRunner(cwd = null) {
  return ({ run, heldOut, timeoutSec = 120 }, treePath, caseDir) => {
    const dir = cwd ?? realpathSync(mkdtempSync(join(tmpdir(), 'check-')));
    if (cwd && heldOut) throw new UsageError('a held-out file needs a copy of the project');
    try {
      if (!cwd) copyTree(treePath, dir);
      if (heldOut) {
        mkdirSync(dirname(join(dir, heldOut.to)), { recursive: true });
        writeFileSync(join(dir, heldOut.to), readFileSync(join(caseDir, heldOut.from)));
      }
      // The code under test was written by a model: it gets no keys and no home folder.
      const env = { PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ''}`, HOME: dir, TMPDIR: tmpdir(), CI: '1', NO_COLOR: '1' };
      const result = spawnSync('/bin/sh', ['-c', run], { cwd: dir, env, encoding: 'utf8', timeout: timeoutSec * 1000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
      return { exitCode: result.status, timedOut: result.error?.code === 'ETIMEDOUT', output: `${result.stdout}\n${result.stderr}` };
    } finally {
      if (!cwd) rmSync(dir, { recursive: true, force: true });
    }
  };
}

/**
 * Verdict of a stored run: `pass`, `fail`, or `excluded` when it ended because of a network, service or limit failure
 * (AC-61) or because the runner was stopped. Its own spending limit is a `fail`.
 */
export function gradeRun(runDir, item, { runCommand = commandRunner() } = {}) {
  const run = loadRun(runDir);
  const trees = Array.from({ length: run.turns.length + 1 }, (_, i) => readTree(treeDir(runDir, i)));
  const last = run.turns.at(-1);
  const complete = last.finished && run.turns.length === item.turns.length;
  const excludedReason = run.meta.stopped && !complete ? 'the runner was stopped' : last.serviceFailure;
  const checks = gradeChecks(item.checks, { run, trees, caseDir: item.dir, runCommand }, item.turns.length);
  const verdict = excludedReason ? 'excluded' : checks.every((check) => check.passed) ? 'pass' : 'fail';
  return { run, trees, result: { verdict, costUsd: run.costUsd === null ? null : round(run.costUsd), durationMs: run.durationMs, excludedReason, checks } };
}

/** Verdict of a case from all its runs. */
export const verdictOf = (runs, wanted) => {
  const counted = runs.filter((run) => run.verdict !== 'excluded');
  if (!runs.length) return 'not-run';
  if (counted.some((run) => run.verdict !== 'pass')) return 'fail';
  return counted.length < wanted ? 'unfinished' : 'pass';
};
