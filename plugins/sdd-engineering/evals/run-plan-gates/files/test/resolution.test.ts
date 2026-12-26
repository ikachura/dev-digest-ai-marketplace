import assert from 'node:assert/strict';
import { test } from 'node:test';
import { medianResolutionHours, resolutionHours } from '../src/domain/resolution.ts';
import type { Ticket } from '../src/domain/ticket.ts';

const ticket = (id: number, closedAt: string | null): Ticket => ({
  id, subject: 'x', body: 'x', status: closedAt ? 'closed' : 'open', createdAt: '2026-01-05T09:00:00.000Z', closedAt,
});

test('takes only closed tickets', () => {
  const tickets = [ticket(1, '2026-01-05T11:30:00.000Z'), ticket(2, null)];
  assert.deepEqual(resolutionHours(tickets), [2.5]);
  assert.equal(medianResolutionHours(tickets), 2.5);
  assert.equal(medianResolutionHours([ticket(2, null)]), null);
});
