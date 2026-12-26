import { median, roundTo } from './numbers.ts';
import type { Ticket } from './ticket.ts';

const HOUR_MS = 3_600_000;

/** Hours from creation to closing, one value for each closed ticket. */
export function resolutionHours(tickets: Ticket[]): number[] {
  return tickets.flatMap(({ createdAt, closedAt }) => (closedAt ? [(Date.parse(closedAt) - Date.parse(createdAt)) / HOUR_MS] : []));
}

/** The median of these hours with one decimal, or null if no ticket is closed. */
export function medianResolutionHours(tickets: Ticket[]): number | null {
  const hours = resolutionHours(tickets);
  return hours.length === 0 ? null : roundTo(median(hours), 1);
}
