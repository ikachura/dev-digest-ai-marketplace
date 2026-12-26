import { text } from './text.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

const row = (ticket) => `<li class="ticket">
  <span class="subject">${escapeHtml(ticket.subject)}</span>
  <span>${text.status[ticket.status]}</span>
  ${ticket.status === 'open' ? `<button type="button" data-close="${ticket.id}">${text.close}</button>` : ''}
</li>`;

/** state: { phase: 'loading' | 'failed' | 'ready', tickets } */
export function renderDesk({ phase, tickets = [] }) {
  if (phase !== 'ready') return `<p>${text[phase]}</p>`;
  if (tickets.length === 0) return `<p>${text.empty}</p>`;
  return `<ul class="tickets">${tickets.map(row).join('')}</ul>`;
}
