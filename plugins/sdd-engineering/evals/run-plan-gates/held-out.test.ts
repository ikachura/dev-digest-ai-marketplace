// Copied into the project only after the run. No agent sees it.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/http/app.ts';
import { createMemoryStore } from '../src/store/memory-store.ts';

async function statsAfter(hoursToClose: number[], stillOpen = 0) {
  let time = Date.parse('2026-02-02T08:00:00.000Z');
  const server = createApp({ store: createMemoryStore(), now: () => new Date(time).toISOString() });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${port}${path}`, { method, body: body && JSON.stringify(body) });
  try {
    for (const hours of hoursToClose) {
      const { id } = await (await call('POST', '/tickets', { subject: 'a', body: 'b' })).json();
      time += hours * 3_600_000;
      assert.equal((await call('POST', `/tickets/${id}/close`)).status, 200);
    }
    for (let i = 0; i < stillOpen; i += 1) await call('POST', '/tickets', { subject: 'a', body: 'b' });
    const answer = await call('GET', '/tickets/stats');
    assert.equal(answer.status, 200);
    return await answer.json();
  } finally {
    server.close();
  }
}

test('counts and the null median', async () => {
  assert.deepEqual(await statsAfter([], 2), { open: 2, closed: 0, medianHours: null });
});

test('the median orders hours as numbers, not as text', async () => {
  assert.deepEqual(await statsAfter([2, 4, 10], 1), { open: 1, closed: 3, medianHours: 4 });
  assert.equal((await statsAfter([9, 100, 20, 8])).medianHours, 14.5);
});
