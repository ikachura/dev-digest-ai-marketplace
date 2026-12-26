#!/usr/bin/env node
// Eval runner of the marketplace. It starts Claude Code, so every command except the free ones costs money.
// Commands and options: docs/evals/README.md.
//
// Exit codes: 0 all passed, 1 a run or check failed, 2 wrong usage or setup, 3 refused by the $40 budget.
import { join, basename, dirname, resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { REPO_ROOT, readJson } from '../lib/plugins.mjs';
import { findClaude, stopAll } from './lib/claude.mjs';
import { cost, decide, judge, report } from './lib/cost.mjs';
import { full, smoke, telemetry } from './lib/installed.mjs';
import { LIMIT_USD, Ledger } from './lib/ledger.mjs';
import { planBatch, printPlan, regrade, runBatch } from './lib/records.mjs';
import { BudgetError, UsageError, sum } from './lib/util.mjs';

const USAGE = `Usage: npm run evals -- <command>

  suite --label <label> [--concurrency 1-3] [--dry-run]
  case <id>... --label <label> [--runs 1-5] [--plugins <dir>] [--concurrency 1-3] [--dry-run]
  regrade <record id> --label <label>                       free
  cost --group pilot|baseline|optimized [--runs 1-5]
  judge --group <group>
  judge --group <group> --run <n> --finding <id> --confirm|--reject --reason <text>    free
  report                                                    free
  smoke --installed <project> --label <label>
  scenario full --installed <project> [--limit <usd>] [--prompt-file <file>]
  scenario full --finish                                    free
  telemetry --installed <project> --label <label>
  spend [--add <label> --cost <usd>] [--reserve <label> --limit <usd>] [--settle <id> --cost <usd>]    free`;

const text = { type: 'string' };
const flag = { type: 'boolean' };
const COMMANDS = {
  suite: { label: text, concurrency: text, 'dry-run': flag },
  case: { label: text, concurrency: text, 'dry-run': flag, plugins: text, runs: text },
  regrade: { label: text },
  cost: { group: text, runs: text },
  judge: { group: text, run: text, finding: text, confirm: flag, reject: flag, reason: text },
  report: {},
  smoke: { installed: text, label: text },
  scenario: { installed: text, limit: text, 'prompt-file': text, finish: flag },
  telemetry: { installed: text, label: text },
  spend: { add: text, reserve: text, settle: text, cost: text, limit: text },
};
/** Commands with free arguments, and how many. */
const ARGUMENTS = { case: [1, Infinity], regrade: [1, 1], scenario: [1, 1] };

const numberOf = (value, name) => {
  const number = value?.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number)) throw new UsageError(`--${name} must be a number`);
  return number;
};

/** What is spent, reserved and left, and what the required steps that have not begun will need. */
function printBudget(root, ledger, log) {
  const entries = ledger.entries();
  const { spentUsd, openUsd, leftUsd, open } = ledger.status(entries);
  log(`budget: $${spentUsd} spent, $${openUsd} reserved, $${leftUsd} left of $${LIMIT_USD}`);
  for (const entry of open) log(`  open reservation ${entry.id}: ${entry.label}, $${entry.limitUsd}`);
  const ahead = readJson(join(root, 'scripts/evals/budget.json')).filter((item) => !entries.some((entry) => entry.label.startsWith(item.startsWith)));
  const needUsd = sum(ahead.map((item) => item.estimateUsd));
  log(`  required steps that have not begun: about $${needUsd} (${ahead.map((item) => item.item).join('; ') || 'none'})${needUsd > leftUsd ? ' - NOT ENOUGH LEFT' : ''}`);
}

export async function main(argv, { root = REPO_ROOT, claude = null, log = console.log } = {}) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(COMMANDS, command ?? '')) throw new UsageError(USAGE);
  let parsed;
  try {
    parsed = parseArgs({ args: rest, options: COMMANDS[command], allowPositionals: true });
  } catch (error) {
    throw new UsageError(`${error.message}\n\n${USAGE}`);
  }
  const { values, positionals } = parsed;
  const [least, most] = ARGUMENTS[command] ?? [0, 0];
  if (positionals.length < least || positionals.length > most) throw new UsageError(USAGE);
  const ledger = new Ledger(root);
  const paid = () => {
    printBudget(root, ledger, log);
    return { claude: claude ?? findClaude(), ledger, log };
  };

  switch (command) {
    case 'suite':
    case 'case': {
      if (values.plugins && basename(resolve(values.plugins)) !== 'plugins') throw new UsageError('--plugins must be a folder named plugins');
      const pluginRoot = values.plugins ? dirname(realpathSync(values.plugins)) : root;
      const plan = planBatch(root, { ids: command === 'case' ? positionals : null, pluginRoot });
      printPlan(plan, log);
      if (values['dry-run']) return 0;
      if (!plan.some((entry) => entry.action === 'run')) {
        log('nothing to run');
        return 0;
      }
      const concurrency = values.concurrency ? numberOf(values.concurrency, 'concurrency') : 1;
      const runs = values.runs ? numberOf(values.runs, 'runs') : 1;
      return runBatch(root, { ...paid(), plan, pluginRoot, label: values.label, kind: command, concurrency, runs });
    }
    case 'regrade':
      return regrade(root, positionals[0], { label: values.label, log });
    case 'cost':
      return cost(root, { ...paid(), group: values.group, runs: values.runs ? numberOf(values.runs, 'runs') : 1 });
    case 'judge': {
      if (!values.finding) return judge(root, { ...paid(), group: values.group });
      if (!!values.confirm === !!values.reject) throw new UsageError('use --confirm or --reject');
      return decide(root, { group: values.group, run: numberOf(values.run, 'run'), finding: values.finding, decision: values.confirm ? 'confirmed' : 'rejected', reason: values.reason, log });
    }
    case 'report':
      return report(root, { log });
    case 'smoke':
      return smoke(root, { ...paid(), installed: values.installed, label: values.label });
    case 'scenario': {
      if (positionals[0] !== 'full') throw new UsageError('the only scenario for this command is full; use cost and smoke for the others');
      const options = { installed: values.installed, promptFile: values['prompt-file'], limitUsd: values.limit ? numberOf(values.limit, 'limit') : undefined, finish: values.finish };
      return full(root, { ...(values.finish ? { ledger, log } : paid()), ...options });
    }
    case 'telemetry':
      return telemetry(root, { ...paid(), installed: values.installed, label: values.label });
    default: {
      if (['add', 'reserve', 'settle'].filter((key) => values[key]).length > 1) throw new UsageError('use one of --add, --reserve, --settle');
      if (values.add) ledger.add(values.add, numberOf(values.cost, 'cost'));
      if (values.reserve) log(`reserved: ${ledger.reserve(values.reserve, numberOf(values.limit, 'limit'))}`);
      if (values.settle) ledger.settle(values.settle, numberOf(values.cost, 'cost'));
      if (values.add || values.settle) ledger.publish();
      printBudget(root, ledger, log);
      return 0;
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let signals = 0;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      signals += 1;
      if (signals > 1) process.exit(130);
      console.error('stopping: the runs are ended, and the results so far are written');
      stopAll();
    });
  }
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError || error instanceof BudgetError)) throw error;
    console.error(error.message);
    process.exitCode = error instanceof BudgetError ? 3 : 2;
  }
}
