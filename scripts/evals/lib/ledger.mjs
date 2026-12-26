// The $40 budget (AC-56). Every model run reserves its own limit here before it starts.
//
//   docs/evals/spend.json    published copy: { limitUsd, entries: [{ id, date, label, limitUsd, costUsd }], totalUsd }
//   .eval-runs/spend.jsonl   live log: { type: 'reserve', id, date, label, limitUsd } and { type: 'settle', id, costUsd }
//
// Both are joined by id, so nothing is counted twice, and nothing is lost when a batch runs before the last one is
// committed. A reservation without a cost counts with its full limit until it is settled.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { readJson } from '../../lib/plugins.mjs';
import { BudgetError, UsageError, publishJson, round, sum, today } from './util.mjs';

export const LIMIT_USD = 40;
const micros = (usd) => Math.round(usd * 1e6);
const amount = (value, name) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new UsageError(`${name} must be a number of USD, not ${value}`);
  return value;
};

export class Ledger {
  constructor(root) {
    this.published = join(root, 'docs/evals/spend.json');
    this.log = join(root, '.eval-runs/spend.jsonl');
    this.lock = join(root, '.eval-runs/spend.lock');
  }

  #locked(action) {
    mkdirSync(dirname(this.lock), { recursive: true });
    const deadline = Date.now() + 10_000;
    let handle;
    while (handle === undefined) {
      try {
        handle = openSync(this.lock, 'wx');
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (Date.now() > deadline) throw new UsageError(`the ledger is locked. If no eval is running, delete ${this.lock}`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
      }
    }
    try {
      writeSync(handle, String(process.pid));
      return action();
    } finally {
      closeSync(handle);
      rmSync(this.lock, { force: true });
    }
  }

  /** All entries; costUsd is null while a reservation is open. A broken file stops everything. */
  entries() {
    if (!existsSync(this.published)) throw new UsageError(`${this.published} is missing, so the money spent is unknown`);
    const file = readJson(this.published);
    if (file.limitUsd !== LIMIT_USD) throw new UsageError(`docs/evals/spend.json: limitUsd must be ${LIMIT_USD}`);
    for (const entry of file.entries) amount(entry.costUsd, `cost of ${entry.id}`);
    if (file.totalUsd !== sum(file.entries.map((entry) => entry.costUsd))) throw new UsageError('docs/evals/spend.json: totalUsd is not the sum of the entries');
    const all = new Map(file.entries.map((entry) => [entry.id, { ...entry, published: true }]));
    if (all.size !== file.entries.length || all.has(undefined)) throw new UsageError('docs/evals/spend.json: every entry needs its own id');
    const lines = existsSync(this.log) ? readFileSync(this.log, 'utf8').split('\n').filter(Boolean) : [];
    for (const line of lines) {
      const event = JSON.parse(line);
      const known = all.get(event.id);
      if (known?.published) continue;
      if (event.type === 'reserve') {
        const { id, date, label, limitUsd } = event;
        all.set(id, { id, date, label, limitUsd: amount(limitUsd, `limit of ${id}`), costUsd: null });
      } else if (event.type === 'settle' && known) known.costUsd = amount(event.costUsd, `cost of ${event.id}`);
      else throw new UsageError(`${this.log}: unknown line`);
    }
    return [...all.values()];
  }

  /** { spentUsd, openUsd, leftUsd, open: [entries] } */
  status(entries = this.entries()) {
    const open = entries.filter((entry) => entry.costUsd === null);
    const spentUsd = sum(entries.map((entry) => entry.costUsd ?? 0));
    const openUsd = sum(open.map((entry) => entry.limitUsd));
    return { spentUsd, openUsd, leftUsd: round(LIMIT_USD - spentUsd - openUsd), open };
  }

  #append(event) {
    appendFileSync(this.log, `${JSON.stringify(event)}\n`);
  }

  /** Reserves a limit and returns the id. Throws BudgetError when spent + open + limit is over $40. */
  reserve(label, limitUsd) {
    if (!(amount(limitUsd, 'limit') > 0)) throw new UsageError('a run needs a limit above 0');
    return this.#locked(() => {
      const { spentUsd, openUsd } = this.status();
      if (micros(spentUsd) + micros(openUsd) + micros(limitUsd) > micros(LIMIT_USD)) {
        throw new BudgetError(`refused: ${label}. Spent $${spentUsd} + reserved $${openUsd} + limit $${limitUsd} is over $${LIMIT_USD}`);
      }
      const id = randomBytes(6).toString('hex');
      this.#append({ type: 'reserve', id, date: today(), label, limitUsd });
      return id;
    });
  }

  settle(id, costUsd) {
    amount(costUsd, 'cost');
    this.#locked(() => {
      const entry = this.entries().find((item) => item.id === id);
      if (!entry) throw new UsageError(`no reservation ${id}`);
      if (entry.costUsd !== null) throw new UsageError(`${id} is already settled at $${entry.costUsd}`);
      this.#append({ type: 'settle', id, costUsd: round(costUsd) });
    });
  }

  /** Money that was spent outside the runner. It is always recorded, also over the limit. */
  add(label, costUsd) {
    amount(costUsd, 'cost');
    return this.#locked(() => {
      const id = randomBytes(6).toString('hex');
      this.#append({ type: 'reserve', id, date: today(), label, limitUsd: costUsd });
      this.#append({ type: 'settle', id, costUsd: round(costUsd) });
      return id;
    });
  }

  /** Writes all settled entries to the published file. Open reservations stay in the local log. */
  publish() {
    this.#locked(() => {
      const entries = this.entries()
        .filter((entry) => entry.costUsd !== null)
        .map(({ id, date, label, limitUsd, costUsd }) => ({ id, date, label, limitUsd, costUsd }));
      publishJson(this.published, { limitUsd: LIMIT_USD, entries, totalUsd: sum(entries.map((entry) => entry.costUsd)) });
    });
  }
}
