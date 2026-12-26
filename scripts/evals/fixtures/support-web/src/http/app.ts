import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { closeTicket, isStatus, parseNewTicket } from '../domain/ticket.ts';
import type { TicketStore } from '../store/memory-store.ts';
import { readDeskFile } from './desk-files.ts';

export type AppOptions = { store: TicketStore; now?: () => string };

const MAX_REQUEST_BYTES = 64 * 1024;

class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw new RequestError(413, 'the request is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'the body must be valid JSON');
  }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

export function createApp({ store, now = () => new Date().toISOString() }: AppOptions): Server {
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const route = `${request.method} ${url.pathname}`;

    if (route === 'GET /tickets') {
      const status = url.searchParams.get('status');
      if (status !== null && !isStatus(status)) throw new RequestError(400, 'status must be open or closed');
      return send(response, 200, { tickets: store.list(status ?? undefined) });
    }
    if (route === 'POST /tickets') {
      const parsed = parseNewTicket(await readJson(request));
      if ('error' in parsed) throw new RequestError(400, parsed.error);
      return send(response, 201, store.add(parsed.value, now()));
    }

    if (request.method === 'GET' && url.pathname.startsWith('/desk/')) {
      const file = await readDeskFile(url.pathname.slice('/desk/'.length));
      if (!file) throw new RequestError(404, 'not found');
      response.writeHead(200, { 'content-type': file.type });
      response.end(file.content);
      return;
    }

    const [, id, action] = url.pathname.match(/^\/tickets\/(\d+)(?:\/(close))?$/) ?? [];
    const ticket = id ? store.get(Number(id)) : null;
    if (!ticket) throw new RequestError(404, 'not found');
    if (request.method === 'GET' && !action) return send(response, 200, ticket);
    if (request.method === 'POST' && action === 'close') {
      const closed = closeTicket(ticket, now());
      if (!closed) throw new RequestError(409, 'the ticket is already closed');
      store.save(closed);
      return send(response, 200, closed);
    }
    throw new RequestError(405, 'method not allowed');
  }

  return createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (error instanceof RequestError) send(response, error.status, { error: error.message });
      else send(response, 500, { error: 'internal error' });
    });
  });
}
