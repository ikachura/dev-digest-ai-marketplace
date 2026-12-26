import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore plain JavaScript without types
import { renderDesk } from '../desk/render.js';
import { startApp } from './helpers.ts';

test('shows one line while loading, after a failure and without tickets', () => {
  assert.equal(renderDesk({ phase: 'loading' }), '<p>Loading tickets…</p>');
  assert.equal(renderDesk({ phase: 'failed' }), '<p>The tickets could not be loaded.</p>');
  assert.equal(renderDesk({ phase: 'ready', tickets: [] }), '<p>No tickets yet.</p>');
});

test('escapes the subject and offers Close only for open tickets', () => {
  const html = renderDesk({
    phase: 'ready',
    tickets: [{ id: 2, subject: '<b>Help</b>', status: 'open' }, { id: 1, subject: 'Old', status: 'closed' }],
  });
  assert.match(html, /&lt;b&gt;Help&lt;\/b&gt;/);
  assert.equal(html.match(/data-close=/g)?.length, 1);
  assert.match(html, /data-close="2"/);
});

test('serves only the files of the page', async (t) => {
  const { call } = await startApp(t);
  const page = await call('GET', '/desk/');
  assert.equal(page.status, 200);
  assert.match(page.type, /text\/html/);
  assert.equal((await call('GET', '/desk/render.js')).status, 200);
  assert.equal((await call('GET', '/desk/other.js')).status, 404);
});
