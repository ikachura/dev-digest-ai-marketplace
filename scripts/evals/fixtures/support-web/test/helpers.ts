import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { createApp } from '../src/http/app.ts';
import { createMemoryStore } from '../src/store/memory-store.ts';

/** Starts the app on a free port with a clock that the test moves. */
export async function startApp(t: TestContext, start = '2026-01-05T09:00:00.000Z') {
  let time = new Date(start).getTime();
  const server = createApp({ store: createMemoryStore(), now: () => new Date(time).toISOString() });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, type: response.headers.get('content-type') ?? '', text, json: () => JSON.parse(text) };
  }

  return {
    call,
    passHours(hours: number) {
      time += hours * 3_600_000;
    },
  };
}
