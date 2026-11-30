'use strict';
// Данни за тестовете, вкарани направо със SQL: така тестът за правило не зависи
// от друг сервиз. Имената са уникални (брояч + случаен суфикс), защото тестът
// за AC-8 срещу реален Postgres споделя базата с други пускания.
const crypto = require('node:crypto');

const suffix = crypto.randomBytes(4).toString('hex');
let n = 0;
const uniq = (prefix) => `${prefix}-${++n}-${suffix}`;

const DAY = 24 * 60 * 60 * 1000;
const at = (base, ms) => new Date(base.getTime() + ms);

async function createUser(db, { email = `${uniq('u')}@example.com`, name = 'Тест' } = {}) {
  const { rows } = await db.query(
    'INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id, email, display_name',
    [email, name]);
  return rows[0];
}

async function createClub(db, { name = uniq('Клуб') } = {}) {
  const { rows } = await db.query('INSERT INTO clubs (name) VALUES ($1) RETURNING id, name', [name]);
  return rows[0];
}

async function addMember(db, userId, clubId, role = 'member') {
  await db.query('INSERT INTO club_memberships (user_id, club_id, role) VALUES ($1, $2, $3)', [userId, clubId, role]);
}

async function createTag(db, name) {
  const { rows } = await db.query(
    'INSERT INTO tags (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id', [name]);
  return rows[0].id;
}

async function createEvent(db, { clubId, createdBy, startsAt, capacity = 10, title = uniq('Събитие'),
  summary = 'Резюме', description = 'Описание', place = 'Зала 1', tags = [] }) {
  const { rows } = await db.query(
    `INSERT INTO events (club_id, created_by, title, summary, description, starts_at, place, capacity)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [clubId, createdBy, title, summary, description, startsAt, place, capacity]);
  const id = rows[0].id;
  for (const tag of tags) {
    await db.query('INSERT INTO event_tags (event_id, tag_id) VALUES ($1, $2)', [id, await createTag(db, tag)]);
  }
  return id;
}

async function register(db, userId, eventId) {
  await db.query('INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)', [userId, eventId]);
}

// Сесия като от вход: в базата е само SHA-256 на токена, токенът отива в бисквитката.
async function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  await db.query('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, hash, new Date(Date.now() + DAY)]);
  return token;
}

const count = async (db, sql, params) => Number((await db.query(sql, params)).rows[0].n);
const registrationsOf = (db, eventId) =>
  count(db, 'SELECT count(*) AS n FROM registrations WHERE event_id = $1', [eventId]);

module.exports = {
  uniq, DAY, at, createUser, createClub, addMember, createTag, createEvent, register, createSession,
  count, registrationsOf,
};
