'use strict';
// SQL за таблицата identities: връзката „акаунт при доставчик (Google sub) → ред в users“.
// `q` е db или транзакцията от db.tx(...).

// Потребителят, на когото принадлежи тази идентичност, или null.
async function findUserBySubject(q, provider, subject) {
  const { rows } = await q.query(
    `SELECT u.id, u.email, u.display_name
       FROM identities i JOIN users u ON u.id = i.user_id
      WHERE i.provider = $1 AND i.subject = $2`,
    [provider, subject],
  );
  return rows[0] ?? null;
}

// Има ли акаунтът вече идентичност при този доставчик (UNIQUE (user_id, provider)).
async function existsForUser(q, userId, provider) {
  const { rows } = await q.query(
    'SELECT 1 FROM identities WHERE user_id = $1 AND provider = $2',
    [userId, provider],
  );
  return rows.length > 0;
}

// Нарушено UNIQUE (provider, subject) или (user_id, provider) стига до сервиза като 23505.
async function insert(q, { userId, provider, subject }) {
  await q.query(
    'INSERT INTO identities (user_id, provider, subject) VALUES ($1, $2, $3)',
    [userId, provider, subject],
  );
}

module.exports = { findUserBySubject, existsForUser, insert };
