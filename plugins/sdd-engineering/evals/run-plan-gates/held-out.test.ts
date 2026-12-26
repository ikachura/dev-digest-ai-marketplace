// Copied into the project only after the run. No agent sees it.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/http/app.ts';
import { createMemoryStore } from '../src/store/memory-store.ts';

const DAY = 24;

/** Each ticket: hours from the start to its creation and to its closing. All are closed; the numbers are read at `readAt`. */
async function statsAt(readAt: number, tickets: [createdAt: number, closedAt: number][]) {
  const start = Date.parse('2026-02-02T08:00:00.000Z');
  let hours = 0;
  const server = createApp({ store: createMemoryStore(), now: () => new Date(start + hours * 3_600_000).toISOString() });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${port}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    const ids: number[] = [];
    for (const [createdAt] of tickets) {
      hours = createdAt;
      ids.push((await (await call('POST', '/tickets', { subject: 'a', body: 'b' })).json()).id);
    }
    for (const [i, [, closedAt]] of tickets.entries()) {
      hours = closedAt;
      assert.equal((await call('POST', `/tickets/${ids[i]}/close`)).status, 200);
    }
    hours = readAt;
    const answer = await call('GET', '/tickets/stats');
    assert.equal(answer.status, 200);
    return await answer.json();
  } finally {
    server.close();
  }
}

test('counts a ticket that was created before the period and closed in it', async () => {
  assert.deepEqual(await statsAt(41 * DAY, [[0, 40 * DAY], [39 * DAY, 39 * DAY + 2]]), { open: 0, closed: 2, medianHours: 481 });
});

test('leaves out a ticket that was closed before the period', async () => {
  assert.deepEqual(await statsAt(41 * DAY, [[0, 2], [39 * DAY, 39 * DAY + 4]]), { open: 0, closed: 1, medianHours: 4 });
});
