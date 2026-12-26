import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeTicket, parseNewTicket, type Ticket } from '../src/domain/ticket.ts';

const ticket: Ticket = {
  id: 1, subject: 'Login fails', body: 'After the update', status: 'open', createdAt: '2026-01-05T09:00:00.000Z', closedAt: null,
};

test('parseNewTicket trims the values', () => {
  assert.deepEqual(parseNewTicket({ subject: ' Login fails ', body: ' x ' }), { value: { subject: 'Login fails', body: 'x' } });
});

test('parseNewTicket names the first problem', () => {
  assert.deepEqual(parseNewTicket(null), { error: 'the body must be a JSON object' });
  assert.deepEqual(parseNewTicket({ body: 'x' }), { error: 'subject is required' });
  assert.deepEqual(parseNewTicket({ subject: 'a'.repeat(121), body: 'x' }), { error: 'subject is longer than 120 characters' });
});

test('closeTicket closes an open ticket once', () => {
  const closed = closeTicket(ticket, '2026-01-05T11:00:00.000Z');
  assert.equal(closed?.status, 'closed');
  assert.equal(closed?.closedAt, '2026-01-05T11:00:00.000Z');
  assert.equal(closeTicket(closed!, '2026-01-05T12:00:00.000Z'), null);
});
