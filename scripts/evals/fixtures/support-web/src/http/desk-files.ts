import { readFile } from 'node:fs/promises';

const FILES: Record<string, string> = {
  'index.html': 'text/html; charset=utf-8',
  'desk.css': 'text/css; charset=utf-8',
  'main.js': 'text/javascript; charset=utf-8',
  'render.js': 'text/javascript; charset=utf-8',
  'text.js': 'text/javascript; charset=utf-8',
};

/** Reads a file of the page. Only the names above are served. */
export async function readDeskFile(name: string): Promise<{ type: string; content: Buffer } | null> {
  const file = name || 'index.html';
  if (!Object.hasOwn(FILES, file)) return null;
  return { type: FILES[file], content: await readFile(new URL(`../../desk/${file}`, import.meta.url)) };
}
