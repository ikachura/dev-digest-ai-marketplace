import { renderDesk } from './render.js';

const root = document.querySelector('#desk');
const show = (state) => {
  root.innerHTML = renderDesk(state);
};

async function load() {
  try {
    const response = await fetch('/tickets');
    if (!response.ok) throw new Error(`status ${response.status}`);
    show({ phase: 'ready', tickets: (await response.json()).tickets });
  } catch {
    show({ phase: 'failed' });
  }
}

root.addEventListener('click', async (event) => {
  const id = event.target.dataset?.close;
  if (!id) return;
  await fetch(`/tickets/${id}/close`, { method: 'POST' });
  await load();
});

show({ phase: 'loading' });
await load();
