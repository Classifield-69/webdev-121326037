'use strict';
// SQL за events и event_tags. Свободните места не се пазят никъде: смятат се тук
// като capacity − броя редове в registrations (миграция 004), за да не се разминат.

// $1 винаги е id на потребителя, който гледа (за is_registered).
const COLUMNS = `
  e.id, e.club_id, c.name AS club_name, e.title, e.summary, e.starts_at, e.place, e.capacity,
  e.capacity - (SELECT count(*) FROM registrations r WHERE r.event_id = e.id)::int AS free_seats,
  EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = e.id AND r.user_id = $1) AS is_registered,
  COALESCE((SELECT array_agg(t.name ORDER BY t.name)
              FROM event_tags et JOIN tags t ON t.id = et.tag_id
             WHERE et.event_id = e.id), '{}'::text[]) AS tags`;

// Предстоящи: starts_at > now. clubId е null за всички клубове.
async function listUpcoming(q, { userId, now, clubId, limit }) {
  const { rows } = await q.query(
    `SELECT ${COLUMNS}
       FROM events e JOIN clubs c ON c.id = e.club_id
      WHERE e.starts_at > $2 AND ($3::int IS NULL OR e.club_id = $3)
      ORDER BY e.starts_at, e.id
      LIMIT $4`,
    [userId, now, clubId, limit]);
  return rows;
}

// Предстоящите събития, за които userId е записан.
async function listRegisteredUpcoming(q, { userId, now }) {
  const { rows } = await q.query(
    `SELECT ${COLUMNS}
       FROM events e
       JOIN clubs c ON c.id = e.club_id
       JOIN registrations reg ON reg.event_id = e.id AND reg.user_id = $1
      WHERE e.starts_at > $2
      ORDER BY e.starts_at, e.id`,
    [userId, now]);
  return rows;
}

// Едно събитие с описание, гледано от userId.
async function findForUser(q, eventId, userId) {
  const { rows } = await q.query(
    `SELECT ${COLUMNS}, e.description
       FROM events e JOIN clubs c ON c.id = e.club_id
      WHERE e.id = $2`,
    [userId, eventId]);
  return rows[0] ?? null;
}

// Заключва реда на събитието до края на транзакцията. Всяко записване и всяка смяна на
// капацитета минава оттук, затова броенето след заключването не може да се размине (AC-8, AC-18).
async function lockById(q, eventId) {
  const { rows } = await q.query(
    'SELECT id, club_id, starts_at, capacity FROM events WHERE id = $1 FOR UPDATE', [eventId]);
  return rows[0] ?? null;
}

// Без заключване: за отписване, където не се брои нищо.
async function findBasic(q, eventId) {
  const { rows } = await q.query('SELECT id, club_id, starts_at, capacity FROM events WHERE id = $1', [eventId]);
  return rows[0] ?? null;
}

async function insert(q, { clubId, createdBy, title, summary, description, startsAt, place, capacity }) {
  const { rows } = await q.query(
    `INSERT INTO events (club_id, created_by, title, summary, description, starts_at, place, capacity)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [clubId, createdBy, title, summary, description, startsAt, place, capacity]);
  return rows[0].id;
}

// Само тези колони могат да се сменят; club_id и created_by — никога.
const EDITABLE = ['title', 'summary', 'description', 'starts_at', 'place', 'capacity'];

async function update(q, eventId, fields, updatedAt) {
  const cols = EDITABLE.filter((c) => fields[c] !== undefined);
  const sets = cols.map((c, i) => `${c} = $${i + 3}`);
  await q.query(
    `UPDATE events SET ${[...sets, 'updated_at = $2'].join(', ')} WHERE id = $1`,
    [eventId, updatedAt, ...cols.map((c) => fields[c])]);
}

// Заменя целия набор тагове на събитието.
async function setTags(q, eventId, tagIds) {
  await q.query('DELETE FROM event_tags WHERE event_id = $1', [eventId]);
  if (tagIds.length) {
    await q.query(
      'INSERT INTO event_tags (event_id, tag_id) SELECT $1, unnest($2::int[])', [eventId, tagIds]);
  }
}

module.exports = { listUpcoming, listRegisteredUpcoming, findForUser, lockById, findBasic, insert, update, setTags };
