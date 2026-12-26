import { createApp } from './http/app.ts';
import { createMemoryStore } from './store/memory-store.ts';

const port = Number(process.env.PORT ?? 3210);
createApp({ store: createMemoryStore() }).listen(port, '127.0.0.1', () => {
  console.log(`support-api listens on http://127.0.0.1:${port}`);
});
