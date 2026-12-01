// Екранът „Моите записвания“ (/my.html): предстоящите събития, за които съм записан,
// и „Отпиши ме“ (AC-11) — картата изчезва без презареждане.
import { pageApi } from './api.js';
import { startPage, errorMessage } from './nav.js';
import { pickState, showState, announce } from './state.js';
import { removeEvent } from './cards.js';
import { eventCard, setBusy } from './card-view.js';
import { el } from './dom.js';

const api = pageApi();
const view = document.querySelector('[data-view]');
const list = view.querySelector('[data-list]');
const status = document.querySelector('[data-announce]');
const heading = document.querySelector('h1');

let events = [];
let started = false;

async function load() {
  showState(view, 'loading');
  try {
    const [, data] = await Promise.all([started ? null : startPage(api), api.get('/api/me/registrations')]);
    started = true;
    events = data.events;
    list.replaceChildren(...events.map((e) => el('li', { 'data-event-id': e.id }, eventCard(e, { action: 'cancel' }))));
    showState(view, pickState({ loading: false, error: null, items: events }));
  } catch (err) {
    showState(view, 'error', { error: errorMessage(err) });
  }
}

list.addEventListener('click', async (e) => {
  const button = e.target.closest('button[data-action="cancel"]');
  if (!button || button.disabled) return;
  const id = Number(button.dataset.id);
  const event = events.find((x) => x.id === id);
  if (!event) return;

  const item = button.closest('li');
  setBusy(button, 'Отписване…');
  try {
    await api.del(`/api/events/${id}/registrations/me`);
    // Фокусът отива на следващата карта (или предишната), а ако няма — на заглавието.
    const neighbour = item.nextElementSibling ?? item.previousElementSibling;
    events = removeEvent(events, id);
    item.remove();
    announce(status, `Отписан си от „${event.title}“. Мястото е освободено.`);
    if (events.length === 0) showState(view, 'empty');
    (neighbour?.querySelector('button:not(:disabled)') ?? heading).focus();
  } catch (err) {
    item.replaceChildren(eventCard(event, { action: 'cancel', error: errorMessage(err) }));
    item.querySelector('button')?.focus();
  }
});

view.querySelector('[data-retry]').addEventListener('click', load);

load();
