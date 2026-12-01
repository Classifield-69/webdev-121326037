// Логиката на формата за събитие без DOM (тества се в Node). Границите са тези от
// src/services/eventService.js и draftService.js; сървърът проверява пак — това е само по-бърз отговор.

export const DRAFT_MAX = 300;
export const TAGS_MAX = 5;
export const LIMITS = { title: 120, summary: 280, description: 5000, place: 200 };

const str = (v) => (typeof v === 'string' ? v : '');
const within = (v, min, max) => {
  const n = str(v).trim().length;
  return n >= min && n <= max;
};

// datetime-local ('2026-12-18T19:30') е в часовата зона на браузъра; към API отива ISO в UTC.
export function toIso(local) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str(local))) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function toLocalInput(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Грешките са в реда на полетата във формата: фокусът отива на първата (AC-17).
export function validateEvent(values, { now = new Date(), editing = false } = {}) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });
  if (!editing && !/^\d+$/.test(str(values.club_id))) add('club_id', 'Избери клуб.');
  if (!within(values.title, 1, LIMITS.title)) add('title', `Заглавието трябва да е от 1 до ${LIMITS.title} знака.`);
  if (!within(values.summary, 1, LIMITS.summary)) add('summary', `Резюмето трябва да е от 1 до ${LIMITS.summary} знака.`);
  if (str(values.description).length > LIMITS.description) add('description', `Описанието може да е най-много ${LIMITS.description} знака.`);
  const iso = toIso(values.starts_at);
  if (!iso) add('starts_at', 'Въведи дата и час на началото.');
  else if (new Date(iso) <= now) add('starts_at', 'Началото трябва да е в бъдещето.');
  if (!within(values.place, 1, LIMITS.place)) add('place', `Мястото трябва да е от 1 до ${LIMITS.place} знака.`);
  const cap = str(values.capacity).trim();
  if (!/^\d+$/.test(cap) || Number(cap) < 1 || Number(cap) > 1000) add('capacity', 'Капацитетът трябва да е цяло число от 1 до 1000.');
  if ((values.tags ?? []).length > TAGS_MAX) add('tags', `Избери най-много ${TAGS_MAX} тага.`);
  return errors;
}

// Отказ от сървъра -> полето, за което е (по началото на изречението от eventService); иначе null.
const EVENT_FIELDS = [
  ['Избери клуб', 'club_id'], ['Няма такъв клуб', 'club_id'], ['Невалиден клуб', 'club_id'],
  ['Заглавието', 'title'], ['Резюмето', 'summary'], ['Описанието', 'description'],
  ['Началото', 'starts_at'], ['Мястото', 'place'], ['Капацитетът', 'capacity'],
  ['Таговете', 'tags'], ['Непознат таг', 'tags'],
];
export const fieldForEvent = (message) => EVENT_FIELDS.find(([prefix]) => message.startsWith(prefix))?.[1] ?? null;

export function eventPayload(values, { editing = false } = {}) {
  const body = {
    title: str(values.title).trim(),
    summary: str(values.summary).trim(),
    description: str(values.description).trim(),
    tags: [...(values.tags ?? [])],
    starts_at: toIso(values.starts_at),
    place: str(values.place).trim(),
    capacity: Number(values.capacity),
  };
  if (!editing) body.club_id = Number(values.club_id);
  return body;
}

// Етикетът над черновата: личи, че е предложение, а не факт, и дали е от модела.
export function draftNote(source) {
  return source === 'model'
    ? 'Предложение от модела Gemini — провери го, преди да го използваш. Нищо не е записано.'
    : 'Чернова без модела: моделът не е достъпен, затова е направена по прости правила от описанието. Провери я, преди да я използваш. Нищо не е записано.';
}

// Черновата сменя само заглавие, резюме и тагове; описание, начало, място и капацитет остават.
export const applyDraft = (values, draft) => ({ ...values, title: draft.title, summary: draft.summary, tags: [...draft.tags] });
