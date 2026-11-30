'use strict';
// SQL за registrations (много-към-много users ↔ events).

async function countForEvent(q, eventId) {
  const { rows } = await q.query('SELECT count(*)::int AS n FROM registrations WHERE event_id = $1', [eventId]);
  return rows[0].n;
}

async function exists(q, userId, eventId) {
  const { rows } = await q.query(
    'SELECT 1 FROM registrations WHERE user_id = $1 AND event_id = $2', [userId, eventId]);
  return rows.length === 1;
}

// Нарушен PRIMARY KEY (user_id, event_id) стига до сервиза с code '23505'.
async function insert(q, userId, eventId) {
  await q.query('INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)', [userId, eventId]);
}

// Връща true, ако е изтрит ред.
async function remove(q, userId, eventId) {
  const { rows } = await q.query(
    'DELETE FROM registrations WHERE user_id = $1 AND event_id = $2 RETURNING user_id', [userId, eventId]);
  return rows.length === 1;
}

module.exports = { countForEvent, exists, insert, remove };
