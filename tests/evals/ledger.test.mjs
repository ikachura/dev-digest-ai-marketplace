import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Ledger } from '../../scripts/evals/lib/ledger.mjs';
import { BudgetError, UsageError } from '../../scripts/evals/lib/util.mjs';

const MODULE = new URL('../../scripts/evals/lib/ledger.mjs', import.meta.url).href;

function ledger(t, spent) {
  const root = mkdtempSync(join(tmpdir(), 'ledger-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'docs/evals'), { recursive: true });
  const file = join(root, 'docs/evals/spend.json');
  const entries = spent ? [{ id: 'old', date: '2026-12-26', label: 'earlier', limitUsd: spent, costUsd: spent }] : [];
  writeFileSync(file, JSON.stringify({ limitUsd: 40, entries, totalUsd: spent }));
  return { root, file, ledger: new Ledger(root), published: () => JSON.parse(readFileSync(file, 'utf8')) };
}

describe('ledger', () => {
  test('refuses 39.50 + 0.60 and accepts 39.40 + 0.60', (t) => {
    assert.throws(() => ledger(t, 39.5).ledger.reserve('x', 0.6), BudgetError);
    const exact = ledger(t, 39.4).ledger;
    exact.reserve('x', 0.6);
    assert.equal(exact.status().leftUsd, 0);
    assert.throws(() => exact.reserve('y', 0.000001), BudgetError);
  });

  test('parallel reservations of several processes cannot pass 40', async (t) => {
    const { root, ledger: own } = ledger(t, 38);
    const code = `import { Ledger } from ${JSON.stringify(MODULE)};
      try { new Ledger(${JSON.stringify(root)}).reserve('parallel', 0.6); console.log('ok'); } catch (e) { console.log(e.constructor.name); }`;
    const outputs = await Promise.all(Array.from({ length: 8 }, async () => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', code]);
      let text = '';
      child.stdout.on('data', (chunk) => (text += chunk));
      await once(child, 'close');
      return text.trim();
    }));
    assert.equal(outputs.filter((text) => text === 'ok').length, 3);
    assert.equal(outputs.filter((text) => text === 'BudgetError').length, 5);
    assert.equal(own.status().openUsd, 1.8);
  });

  test('a reservation of a killed run counts with its full limit until it is settled', async (t) => {
    const { root, ledger: own } = ledger(t, 38);
    const child = spawn(process.execPath, ['--input-type=module', '-e', `import { Ledger } from ${JSON.stringify(MODULE)};
      new Ledger(${JSON.stringify(root)}).reserve('killed', 1.5); console.log('ready'); setInterval(() => {}, 1000);`]);
    await once(child.stdout, 'data');
    child.kill('SIGKILL');
    await once(child, 'close');
    assert.throws(() => own.reserve('next', 0.6), BudgetError);
    own.settle(own.status().open[0].id, 0.2);
    own.reserve('next', 0.6);
    assert.equal(own.status().spentUsd, 38.2);
  });

  test('two batches without a commit between them, also when the published file is reset by Git', (t) => {
    const { ledger: own, file, published } = ledger(t, 1);
    const before = readFileSync(file, 'utf8');
    own.settle(own.reserve('first', 2), 0.5);
    own.publish();
    own.settle(own.reserve('second', 2), 0.25);
    own.publish();
    assert.equal(published().totalUsd, 1.75);
    assert.equal(published().entries.length, 3);
    writeFileSync(file, before);
    assert.equal(own.status().spentUsd, 1.75);
  });

  test('an open reservation is not published as a cost', (t) => {
    const { ledger: own, published } = ledger(t, 1);
    own.reserve('open', 2);
    own.publish();
    assert.equal(published().entries.length, 1);
    assert.equal(own.status().openUsd, 2);
  });

  test('a missing or edited file, an unknown id and a second settlement stop everything', (t) => {
    const { ledger: own, file, published } = ledger(t, 1);
    const id = own.reserve('x', 1);
    own.settle(id, 0.4);
    assert.throws(() => own.settle(id, 0.1), UsageError);
    assert.throws(() => own.settle('none', 0.1), UsageError);
    assert.throws(() => own.reserve('x', Number.NaN), UsageError);
    assert.throws(() => own.reserve('x', 0), UsageError);
    writeFileSync(file, JSON.stringify({ ...published(), totalUsd: 0.5 }));
    assert.throws(() => own.reserve('x', 1), /totalUsd/);
    writeFileSync(file, JSON.stringify({ limitUsd: 100, entries: [], totalUsd: 0 }));
    assert.throws(() => own.reserve('x', 1), /limitUsd/);
    rmSync(file);
    assert.throws(() => own.reserve('x', 1), /missing/);
  });
});
