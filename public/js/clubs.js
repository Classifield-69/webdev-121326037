// Екранът „Клубове“ (/clubs.html): всички клубове, моята роля и „Присъедини се“.
import { pageApi } from './api.js';
import { startPage, errorMessage } from './nav.js';
import { pickState, showState, announce } from './state.js';
import { replaceClub } from './cards.js';
import { setBusy } from './card-view.js';
import { el } from './dom.js';

const api = pageApi();
const view = document.querySelector('[data-view]');
const list = view.querySelector('[data-list]');
const status = document.querySelector('[data-announce]');

let clubs = [];

const ROLE = { organizer: 'Организатор', member: 'Член' };

function clubCard(club, error = '') {
  const titleId = `club-${club.id}-title`;
  const actions = el('div', { class: 'card__actions' });
  if (club.my_role) {
    actions.append(el('a', { class: 'button button--quiet', href: `/events.html?club_id=${club.id}`, 'aria-describedby': titleId }, 'Събития на клуба'));
  } else {
    actions.append(el('button', { type: 'button', class: 'button', 'data-id': club.id, 'aria-describedby': titleId }, 'Присъедини се'));
  }
  return el('article', { class: 'card card--compact', 'aria-labelledby': titleId, tabindex: '-1' },
    el('div', { class: 'card__body' },
      el('h2', { class: 'card__title', id: titleId }, club.name),
      club.my_role ? el('p', {}, el('span', { class: 'badge' }, ROLE[club.my_role])) : null,
      el('p', { class: 'card__summary' }, club.description || 'Клубът още няма описание.')),
    actions,
    error ? el('p', { class: 'card__error', role: 'alert' }, error) : null);
}

const item = (club, error) => el('li', { 'data-club-id': club.id }, clubCard(club, error));

async function load() {
  showState(view, 'loading');
  try {
    ({ clubs } = await startPage(api));
    list.replaceChildren(...clubs.map((c) => item(c)));
    showState(view, pickState({ loading: false, error: null, items: clubs }));
  } catch (err) {
    showState(view, 'error', { error: errorMessage(err) });
  }
}

list.addEventListener('click', async (e) => {
  const button = e.target.closest('button[data-id]');
  if (!button || button.disabled) return;
  const id = Number(button.dataset.id);
  const club = clubs.find((c) => c.id === id);
  if (!club) return;

  const li = button.closest('li');
  setBusy(button, 'Присъединяване…');
  try {
    const { club: joined } = await api.post(`/api/clubs/${id}/members`);
    clubs = replaceClub(clubs, joined);
    li.replaceChildren(clubCard(joined));
    announce(status, `Вече си член на „${joined.name}“. Можеш да се записваш за събитията му.`);
  } catch (err) {
    li.replaceChildren(clubCard(club, errorMessage(err)));
  }
  (li.querySelector('.card__actions a, .card__actions button:not(:disabled)') ?? li.querySelector('.card')).focus();
});

view.querySelector('[data-retry]').addEventListener('click', load);

load();
