export type TicketStatus = 'open' | 'closed';

export type Ticket = {
  id: number;
  subject: string;
  body: string;
  status: TicketStatus;
  createdAt: string;
  closedAt: string | null;
};

export type NewTicket = { subject: string; body: string };

export const MAX_SUBJECT = 120;
export const MAX_BODY = 5000;

/** Checks the input of a new ticket. Returns the cleaned values or the first problem. */
export function parseNewTicket(input: unknown): { value: NewTicket } | { error: string } {
  if (typeof input !== 'object' || input === null) return { error: 'the body must be a JSON object' };
  const { subject, body } = input as Record<string, unknown>;
  if (typeof subject !== 'string' || subject.trim() === '') return { error: 'subject is required' };
  if (subject.trim().length > MAX_SUBJECT) return { error: `subject is longer than ${MAX_SUBJECT} characters` };
  if (typeof body !== 'string' || body.trim() === '') return { error: 'body is required' };
  if (body.trim().length > MAX_BODY) return { error: `body is longer than ${MAX_BODY} characters` };
  return { value: { subject: subject.trim(), body: body.trim() } };
}

export function isStatus(value: string): value is TicketStatus {
  return value === 'open' || value === 'closed';
}

/** Returns the closed ticket, or null if it is closed already. */
export function closeTicket(ticket: Ticket, now: string): Ticket | null {
  if (ticket.status === 'closed') return null;
  return { ...ticket, status: 'closed', closedAt: now };
}
