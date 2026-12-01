'use strict';
// Събития: предстоящи (AC-2), едно събитие, създаване (AC-12) и редакция (AC-18).
// Правата са тук, не в route-а (изискване 10): само организатор на клуба пише.
const clubs = require('../data/clubs');
const memberships = require('../data/memberships');
const events = require('../data/events');
const tags = require('../data/tags');
const registrations = require('../data/registrations');
const { validation, forbidden, notFound, conflict } = require('./errors');
const { isId, requireUser } = require('./validate');

const LIMIT_MAX = 50;
const TAGS_MAX = 5;

const MSG = {
  badClub: 'Невалиден клуб.',
  limit: `Броят трябва да е цяло число от 1 до ${LIMIT_MAX}.`,
  chooseClub: 'Избери клуб.',
  noClub: 'Няма такъв клуб.',
  noEvent: 'Няма такова събитие.',
  forbiddenCreate: 'Само организатор на клуба може да създава събития.',
  forbiddenEdit: 'Само организатор на клуба може да редактира събитието.', // AC-18
  started: 'Събитието вече е започнало и не може да се редактира.',
  below: 'Капацитетът не може да е по-малък от броя на записаните.',     // AC-18
  nothing: 'Няма какво да се промени.',
  data: 'Невалидни данни за събитието.',
  title: 'Заглавието трябва да е от 1 до 120 знака.',
  summary: 'Резюмето трябва да е от 1 до 280 знака.',
  description: 'Описанието може да е най-много 5000 знака.',
  place: 'Мястото трябва да е от 1 до 200 знака.',
  capacity: 'Броят места трябва да е цяло число от 1 до 1000.',
  startsAt: 'Началото трябва да е дата и час в ISO формат с часова зона.',
  past: 'Началото трябва да е в бъдещето.',
  tags: `Таговете трябва да са списък от най-много ${TAGS_MAX} имена.`,
  unknownTag: (name) => `Непознат таг: „${name}“.`,
};

function text(value, min, max, message) {
  if (typeof value !== 'string') throw validation(message);
  const s = value.trim();
  if (s.length < min || s.length > max) throw validation(message);
  return s;
}

function capacity(value) {
  if (!Number.isInteger(value) || value < 1 || value > 1000) throw validation(MSG.capacity);
  return value;
}

// Изисква часова зона (Z или ±hh:mm): без нея не е ясно кое време е имал предвид клиентът.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function startsAt(value, now) {
  const m = typeof value === 'string' ? ISO.exec(value) : null;
  if (!m) throw validation(MSG.startsAt);
  // V8 приема 30 февруари като 2 март; Date.UTC прави същото, затова сравняваме обратно.
  const [, y, mo, d] = m;
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).toISOString().slice(0, 10);
  if (day !== `${y}-${mo}-${d}`) throw validation(MSG.startsAt);
  const date = new Date(value);
  if (date <= now) throw validation(MSG.past);
  return date;
}

// Имена от затворения списък; главните букви и интервалите не са от значение, повторенията се махат.
function tagNames(value) {
  if (!Array.isArray(value) || value.length > TAGS_MAX) throw validation(MSG.tags);
  const names = value.map((t) => {
    if (typeof t !== 'string') throw validation(MSG.tags);
    const s = t.trim().toLowerCase();
    if (s.length < 1 || s.length > 30) throw validation(MSG.tags);
    return s;
  });
  return [...new Set(names)];
}

// Ред на проверките = ред на съобщенията, когато няколко полета са грешни.
const CHECKS = {
  title: (v) => text(v, 1, 120, MSG.title),
  summary: (v) => text(v, 1, 280, MSG.summary),
  description: (v) => text(v, 0, 5000, MSG.description),
  starts_at: (v, now) => startsAt(v, now),
  place: (v) => text(v, 1, 200, MSG.place),
  capacity,
  tags: tagNames,
};
const DEFAULTS = { description: '', tags: [] };

// partial: при PATCH липсващо поле значи „не го пипай“; непознатите полета се игнорират.
function checkFields(data, { partial, now }) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw validation(MSG.data);
  const out = {};
  for (const [key, check] of Object.entries(CHECKS)) {
    const value = data[key];
    if (value === undefined && partial) continue;
    if (value === undefined && Object.hasOwn(DEFAULTS, key)) {
      out[key] = DEFAULTS[key];
      continue;
    }
    out[key] = check(value, now);
  }
  return out;
}

async function resolveTags(q, names) {
  const rows = await tags.findByNames(q, names);
  const known = new Set(rows.map((r) => r.name));
  const missing = names.find((n) => !known.has(n));
  if (missing !== undefined) throw validation(MSG.unknownTag(missing));
  return rows.map((r) => r.id);
}

// pg и PGlite връщат Date; навън винаги излиза ISO низ в UTC (и към MCP).
const toEvent = (row) => ({ ...row, starts_at: new Date(row.starts_at).toISOString() });

function createEventService(db, { now = () => new Date() } = {}) {
  async function listUpcoming(user, { clubId, limit } = {}) {
    requireUser(user);
    if (clubId !== undefined && !isId(clubId)) throw validation(MSG.badClub);
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= LIMIT_MAX)) {
      throw validation(MSG.limit);
    }
    const rows = await events.listUpcoming(db, {
      userId: user.id, now: now(), clubId: clubId ?? null, limit: limit ?? LIMIT_MAX,
    });
    return rows.map(toEvent);
  }

  async function get(user, eventId) {
    requireUser(user);
    const row = isId(eventId) ? await events.findForUser(db, eventId, user.id) : null;
    if (!row) throw notFound(MSG.noEvent);
    return toEvent(row);
  }

  async function create(user, clubId, data) {
    requireUser(user);
    if (!isId(clubId)) throw validation(MSG.chooseClub);
    const club = await clubs.findWithRole(db, clubId, user.id);
    if (!club) throw notFound(MSG.noClub);
    // Правата преди полетата: чужд потребител не научава правилата за валидация.
    if (club.my_role !== 'organizer') throw forbidden(MSG.forbiddenCreate);
    const fields = checkFields(data, { partial: false, now: now() });

    return db.tx(async (t) => {
      const tagIds = await resolveTags(t, fields.tags);
      const id = await events.insert(t, {
        clubId, createdBy: user.id, title: fields.title, summary: fields.summary,
        description: fields.description, startsAt: fields.starts_at, place: fields.place, capacity: fields.capacity,
      });
      await events.setTags(t, id, tagIds);
      return toEvent(await events.findForUser(t, id, user.id));
    });
  }

  async function update(user, eventId, data) {
    requireUser(user);
    if (!isId(eventId)) throw notFound(MSG.noEvent);
    const at = now();
    return db.tx(async (t) => {
      // FOR UPDATE: едновременно записване чака, докато капацитетът е сменен (или обратното).
      const event = await events.lockById(t, eventId);
      if (!event) throw notFound(MSG.noEvent);
      if ((await memberships.findRole(t, user.id, event.club_id)) !== 'organizer') throw forbidden(MSG.forbiddenEdit);
      if (new Date(event.starts_at) <= at) throw conflict(MSG.started);

      const fields = checkFields(data, { partial: true, now: at });
      if (Object.keys(fields).length === 0) throw validation(MSG.nothing);
      if (fields.capacity !== undefined && fields.capacity < await registrations.countForEvent(t, eventId)) {
        throw conflict(MSG.below);
      }
      const tagIds = fields.tags === undefined ? null : await resolveTags(t, fields.tags);
      await events.update(t, eventId, fields, at);
      if (tagIds) await events.setTags(t, eventId, tagIds);
      return toEvent(await events.findForUser(t, eventId, user.id));
    });
  }

  return { listUpcoming, get, create, update };
}

module.exports = { createEventService, toEvent };
