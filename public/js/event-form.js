// Екранът за организатори (/event-form.html): ново събитие (AC-12) или редакция с ?id=N (AC-18),
// и чернова от едно изречение (AC-19, POST /api/events/draft — същият draftService като MCP draft_event).
// Черновата е само предложение: попълва полетата едва след „Използвай предложението“ и не записва нищо.
import { pageApi } from './api.js';
import { startPage, errorMessage } from './nav.js';
import { showState, announce } from './state.js';
import { el } from './dom.js';
import { setBusy, clearBusy } from './card-view.js';
import { clearErrors, showErrors, showFormError } from './form.js';
import {
  DRAFT_MAX, validateEvent, fieldForEvent, eventPayload, toLocalInput, draftNote, applyDraft,
} from './event-rules.js';

const api = pageApi();
const view = document.querySelector('[data-view]');
const heading = document.querySelector('h1');
const status = document.querySelector('[data-announce]');
const form = document.getElementById('event-form');
const submit = form.querySelector('[type="submit"]');
const savedLink = document.querySelector('[data-saved-link]');
const draftForm = document.getElementById('draft-form');
const draftButton = draftForm.querySelector('[type="submit"]');
const thinking = document.querySelector('[data-thinking]');
const suggestion = document.querySelector('[data-suggestion]');

const idParam = new URLSearchParams(location.search).get('id');
let eventId = /^\d+$/.test(idParam ?? '') ? Number(idParam) : null;
let lastDraft = null;

const TEXT_FIELDS = ['title', 'summary', 'description', 'starts_at', 'place', 'capacity'];

// ---------- зареждане ----------
async function load() {
  showState(view, 'loading');
  try {
    const [{ clubs }, { tags }, existing] = await Promise.all([
      startPage(api), api.get('/api/tags'), eventId ? api.get(`/api/events/${eventId}`) : null,
    ]);
    const own = clubs.filter((c) => c.my_role === 'organizer');
    if (existing && !own.some((c) => c.id === existing.event.club_id)) {
      return deny('Само организатор на клуба може да редактира това събитие.');
    }
    if (own.length === 0) {
      return deny('Само организатор на клуб може да създава събития. Можеш да се записваш за събитията на клубовете си.');
    }
    fillClubs(own);
    fillTags(tags);
    if (existing) enterEdit(existing.event);
    showState(view, 'ready');
  } catch (err) {
    showState(view, 'error', { error: errorMessage(err) });
  }
}

function deny(message) {
  view.querySelector('[data-empty-text]').textContent = message;
  showState(view, 'empty');
}

function fillClubs(own) {
  const select = form.elements.club_id;
  select.replaceChildren(el('option', { value: '' }, 'Избери клуб'), ...own.map((c) => el('option', { value: c.id }, c.name)));
  if (own.length === 1) select.value = String(own[0].id);
}

function fillTags(tags) {
  const box = form.querySelector('[data-tag-list]');
  box.replaceChildren(...tags.map((name, i) => el('label', { class: 'checkbox', for: `tag-${i}` },
    el('input', { type: 'checkbox', id: `tag-${i}`, name: 'tags', value: name }), name)));
}

function readValues() {
  const data = new FormData(form);
  const values = Object.fromEntries(TEXT_FIELDS.map((f) => [f, data.get(f) ?? '']));
  return { ...values, club_id: form.elements.club_id.value, tags: data.getAll('tags') };
}

function setValues(values) {
  for (const f of TEXT_FIELDS) if (values[f] !== undefined) form.elements[f].value = values[f];
  for (const box of form.querySelectorAll('input[name="tags"]')) box.checked = values.tags.includes(box.value);
}

// След запис или при ?id=N формата е за редакция: клубът е заключен, заглавието и бутонът го казват.
function enterEdit(event) {
  eventId = event.id;
  heading.textContent = 'Редакция на събитие';
  document.title = `Редакция: ${event.title} · Клубни събития`;
  form.elements.club_id.value = String(event.club_id);
  form.elements.club_id.disabled = true;
  submit.textContent = 'Запази промените';
  document.querySelector('[data-organizer-only] a')?.removeAttribute('aria-current');
  setValues({ ...event, starts_at: toLocalInput(event.starts_at), capacity: String(event.capacity) });
  savedLink.href = `/events.html?club_id=${event.club_id}`;
}

// ---------- запис ----------
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(form);
  savedLink.hidden = true;
  const editing = eventId !== null;
  const values = readValues();
  const errors = validateEvent(values, { now: new Date(), editing });
  if (errors.length) return showErrors(form, errors);

  setBusy(submit, 'Запазване…');
  try {
    const body = eventPayload(values, { editing });
    const { event } = editing ? await api.patch(`/api/events/${eventId}`, body) : await api.post('/api/events', body);
    clearBusy(submit);
    enterEdit(event);
    history.replaceState(null, '', `/event-form.html?id=${event.id}`);
    savedLink.hidden = false;
    announce(status, editing ? `Промените по „${event.title}“ са запазени.` : `Събитието „${event.title}“ е създадено.`);
  } catch (err) {
    clearBusy(submit);
    const message = errorMessage(err);
    const field = fieldForEvent(message);
    if (field) showErrors(form, [{ field, message }]);
    else showFormError(form, message);
  }
});

// ---------- чернова от модела ----------
draftForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors(draftForm);
  const text = draftForm.elements.draft_text.value.trim();
  if (text === '' || text.length > DRAFT_MAX) {
    return showErrors(draftForm, [{ field: 'draft_text', message: `Опиши събитието с едно изречение до ${DRAFT_MAX} знака.` }]);
  }

  setBusy(draftButton, 'Моделът мисли…');
  suggestion.hidden = true;
  thinking.textContent = 'Моделът мисли… Обикновено отнема няколко секунди. Ако не отговори до 10 секунди, ще получиш чернова без модела. Междувременно можеш да попълваш формата.';
  try {
    const { draft, source } = await api.post('/api/events/draft', { text });
    lastDraft = draft;
    showSuggestion(draft, source);
  } catch (err) {
    showErrors(draftForm, [{ field: 'draft_text', message: errorMessage(err) }]);
  } finally {
    clearBusy(draftButton);
    thinking.textContent = '';
  }
});

function showSuggestion(draft, source) {
  suggestion.dataset.source = source;
  suggestion.querySelector('[data-suggestion-title]').textContent = source === 'model' ? 'Предложение от модела' : 'Чернова без модела';
  suggestion.querySelector('[data-suggestion-note]').textContent = draftNote(source);
  suggestion.querySelector('[data-suggestion-fields]').replaceChildren(
    el('dt', {}, 'Заглавие'), el('dd', {}, draft.title),
    el('dt', {}, 'Резюме'), el('dd', {}, draft.summary),
    el('dt', {}, 'Тагове'), el('dd', {}, draft.tags.length ? draft.tags.join(', ') : 'без тагове'));
  suggestion.hidden = false;
  announce(status, source === 'model' ? 'Моделът предложи чернова. Прегледай я под полето.' : 'Моделът не е достъпен. Направена е чернова без модела.');
}

suggestion.querySelector('[data-apply]').addEventListener('click', () => {
  if (!lastDraft) return;
  setValues(applyDraft(readValues(), lastDraft));
  announce(status, 'Предложението е попълнено във формата. Провери полетата и натисни „Запази“.');
  form.elements.title.focus();
});

view.querySelector('[data-retry]').addEventListener('click', load);

load();
