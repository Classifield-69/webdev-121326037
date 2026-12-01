// Екранът „Предстоящи събития“ (/events.html): AC-2 (списък с места), AC-6 и AC-11 (записване
// и отписване без презареждане), AC-7…10 и AC-17 (откази като изречение в role="alert").
import { pageApi } from './api.js';
import { startPage, errorMessage } from './nav.js';
import { pickState, showState, announce } from './state.js';
import { cardAction, canEdit, rolesByClub, replaceEvent, afterCancel, replaceClub } from './cards.js';
import { eventCard, setBusy } from './card-view.js';
import { el } from './dom.js';

const api = pageApi();
const view = document.querySelector('[data-view]');
const list = view.querySelector('[data-list]');
const emptyText = view.querySelector('[data-empty-text]');
const status = document.querySelector('[data-announce]');
const filter = document.getElementById('club-filter');

let events = [];
let clubs = null; // null — още не са заредени (заедно с навигацията)
let roles = new Map();

const initialClub = new URLSearchParams(location.search).get('club_id');
let clubFilter = /^\d+$/.test(initialClub ?? '') ? initialClub : '';

// ---------- зареждане ----------
async function load() {
  showState(view, 'loading');
  try {
    const query = clubFilter ? `?club_id=${clubFilter}` : '';
    const [context, data] = await Promise.all([clubs ? null : startPage(api), api.get(`/api/events${query}`)]);
    if (context) {
      clubs = context.clubs;
      fillFilter();
    }
    roles = rolesByClub(clubs);
    events = data.events;
    render();
  } catch (err) {
    showState(view, 'error', { error: errorMessage(err) });
  }
}

function fillFilter() {
  filter.replaceChildren(el('option', { value: '' }, 'Всички клубове'),
    ...clubs.map((c) => el('option', { value: c.id }, c.name)));
  filter.value = clubs.some((c) => String(c.id) === clubFilter) ? clubFilter : '';
  clubFilter = filter.value;
  filter.disabled = false;
}

const card = (event, error) => {
  const role = roles.get(event.club_id) ?? null;
  return eventCard(event, { action: cardAction(event, role), editable: canEdit(role), error });
};

function render() {
  list.replaceChildren(...events.map((e) => el('li', { 'data-event-id': e.id }, card(e))));
  emptyText.textContent = clubFilter
    ? 'Този клуб няма предстоящи събития. Избери „Всички клубове“ или виж другите клубове.'
    : 'Няма предстоящи събития в клубовете. Присъедини се към клуб, за да виждаш какво организира.';
  showState(view, pickState({ loading: false, error: null, items: events }));
}

function redraw(ids, errorFor = {}) {
  for (const id of ids) {
    const item = list.querySelector(`[data-event-id="${id}"]`);
    const event = events.find((e) => e.id === id);
    if (item && event) item.replaceChildren(card(event, errorFor[id]));
  }
}

// Фокусът остава на същата карта: новият бутон, иначе линкът, иначе самата карта.
function focusCard(id) {
  const item = list.querySelector(`[data-event-id="${id}"]`);
  const target = item?.querySelector('.card__actions button:not(:disabled), .card__actions a') ?? item?.querySelector('.card');
  target?.focus();
}

// ---------- действия ----------
const BUSY = { register: 'Записване…', cancel: 'Отписване…', join: 'Присъединяване…' };

async function run(action, event) {
  if (action === 'register') {
    const { event: updated } = await api.post(`/api/events/${event.id}/registrations`);
    events = replaceEvent(events, updated); // AC-6: новите free_seats от отговора на 201
    return { ids: [event.id], message: `Записан си за „${event.title}“.` };
  }
  if (action === 'cancel') {
    await api.del(`/api/events/${event.id}/registrations/me`);
    events = afterCancel(events, event.id); // AC-11
    return { ids: [event.id], message: `Отписан си от „${event.title}“. Мястото е освободено.` };
  }
  const { club } = await api.post(`/api/clubs/${event.club_id}/members`);
  clubs = replaceClub(clubs, club);
  roles = rolesByClub(clubs);
  const ids = events.filter((e) => e.club_id === club.id).map((e) => e.id);
  return { ids, message: `Вече си член на „${club.name}“. Можеш да се запишеш.` };
}

// След 409 (пълно, започнало, вече записан) картата може да е остаряла: взимаме я наново.
async function refresh(id) {
  try {
    const { event } = await api.get(`/api/events/${id}`);
    events = replaceEvent(events, event);
  } catch {
    // Остава старата карта; изречението за първоначалния отказ все пак се показва.
  }
}

list.addEventListener('click', async (e) => {
  const button = e.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const id = Number(button.dataset.id);
  const event = events.find((x) => x.id === id);
  if (!event) return;

  const { action } = button.dataset;
  setBusy(button, BUSY[action]);
  try {
    const { ids, message } = await run(action, event);
    redraw(ids);
    announce(status, message);
  } catch (err) {
    if (err.status === 409) await refresh(id);
    redraw([id], { [id]: errorMessage(err) });
  }
  focusCard(id);
});

filter.addEventListener('change', () => {
  clubFilter = filter.value;
  const url = new URL(location.href);
  if (clubFilter) url.searchParams.set('club_id', clubFilter);
  else url.searchParams.delete('club_id');
  history.replaceState(null, '', url);
  load();
});

view.querySelector('[data-retry]').addEventListener('click', load);

load();
