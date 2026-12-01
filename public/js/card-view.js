// Картата на събитие като DOM — общата за /events.html и /my.html.
// Кой бутон да има, решава cards.js (cardAction); тук само се рисува.
import { seatsText } from './cards.js';
import { formatStart } from './format.js';
import { el } from './dom.js';

const LABELS = {
  register: ['Запиши ме', 'button'],
  cancel: ['Отпиши ме', 'button button--quiet'],
  join: ['Присъедини се към клуба', 'button button--quiet'],
};

export function eventCard(event, { action, editable = false, error = '' }) {
  const titleId = `event-${event.id}-title`;
  const full = event.free_seats <= 0;

  const seats = el('p', { class: full ? 'card__seats card__seats--full' : 'card__seats' }, seatsText(event));
  if (event.is_registered) seats.append(' ', el('span', { class: 'badge' }, 'Записан си'));

  const body = el('div', { class: 'card__body' },
    el('p', { class: 'card__club' }, event.club_name),
    el('h2', { class: 'card__title', id: titleId }, event.title),
    el('p', { class: 'card__summary' }, event.summary),
    el('dl', { class: 'card__meta' },
      el('dt', {}, 'Начало'), el('dd', {}, el('time', { datetime: event.starts_at }, formatStart(event.starts_at))),
      el('dt', {}, 'Място'), el('dd', {}, event.place)),
    event.tags.length ? el('ul', { class: 'tags', 'aria-label': 'Тагове' }, ...event.tags.map((t) => el('li', { class: 'tag' }, t))) : null,
    seats);

  const box = el('div', { class: 'card__actions' });
  if (action === 'full') {
    box.append(el('button', { type: 'button', class: 'button', disabled: true, 'aria-describedby': titleId }, 'Няма свободни места'));
  } else {
    const [label, cls] = LABELS[action];
    box.append(el('button', { type: 'button', class: cls, 'data-action': action, 'data-id': event.id, 'aria-describedby': titleId }, label));
  }
  if (editable) {
    box.append(el('a', { class: 'button button--quiet', href: `/event-form.html?id=${event.id}`, 'aria-describedby': titleId }, 'Редактирай'));
  }

  // tabindex="-1": ако след действие няма активен бутон (напр. пълно), фокусът остава на картата.
  return el('article', { class: 'card', 'aria-labelledby': titleId, tabindex: '-1' },
    body, box, error ? el('p', { class: 'card__error', role: 'alert' }, error) : null);
}

// Бутон, който чака сървъра: неактивен, aria-busy и текст какво става.
export function setBusy(button, label) {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.dataset.label = button.textContent;
  button.textContent = label;
}

export function clearBusy(button) {
  button.disabled = false;
  button.removeAttribute('aria-busy');
  if (button.dataset.label) button.textContent = button.dataset.label;
}
