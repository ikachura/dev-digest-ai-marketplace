import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startApp } from './helpers.ts';

test('creates, reads and lists tickets, newest first', async (t) => {
  const { call } = await startApp(t);
  const first = await call('POST', '/tickets', { subject: 'First', body: 'one' });
  assert.equal(first.status, 201);
  await call('POST', '/tickets', { subject: 'Second', body: 'two' });

  assert.equal((await call('GET', '/tickets/1')).json().subject, 'First');
  const { tickets } = (await call('GET', '/tickets')).json();
  assert.deepEqual(tickets.map((ticket: { subject: string }) => ticket.subject), ['Second', 'First']);
});

test('closes a ticket once and filters by status', async (t) => {
  const { call, passHours } = await startApp(t);
  await call('POST', '/tickets', { subject: 'First', body: 'one' });
  await call('POST', '/tickets', { subject: 'Second', body: 'two' });
  passHours(2);

  const closed = await call('POST', '/tickets/1/close');
  assert.equal(closed.status, 200);
  assert.equal(closed.json().closedAt, '2026-01-05T11:00:00.000Z');
  assert.equal((await call('POST', '/tickets/1/close')).status, 409);
  assert.deepEqual((await call('GET', '/tickets?status=open')).json().tickets.map((ticket: { id: number }) => ticket.id), [2]);
});

test('answers with an error for bad input', async (t) => {
  const { call } = await startApp(t);
  assert.equal((await call('POST', '/tickets', { subject: '', body: 'x' })).status, 400);
  assert.equal((await call('GET', '/tickets?status=new')).status, 400);
  assert.deepEqual((await call('GET', '/tickets/7')).json(), { error: 'not found' });
  assert.equal((await call('GET', '/other')).status, 404);
});
