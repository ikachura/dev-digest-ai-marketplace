import type { NewTicket, Ticket, TicketStatus } from '../domain/ticket.ts';

export type TicketStore = {
  add(input: NewTicket, now: string): Ticket;
  get(id: number): Ticket | null;
  /** Newest first. */
  list(status?: TicketStatus): Ticket[];
  save(ticket: Ticket): void;
};

export function createMemoryStore(): TicketStore {
  const tickets = new Map<number, Ticket>();
  let lastId = 0;
  return {
    add(input, now) {
      lastId += 1;
      const ticket: Ticket = { id: lastId, ...input, status: 'open', createdAt: now, closedAt: null };
      tickets.set(ticket.id, ticket);
      return ticket;
    },
    get: (id) => tickets.get(id) ?? null,
    list: (status) => [...tickets.values()].filter((ticket) => !status || ticket.status === status).reverse(),
    save(ticket) {
      tickets.set(ticket.id, ticket);
    },
  };
}
