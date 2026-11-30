'use strict';
// SQL за таблицата users. `q` е db или транзакцията от db.tx(...).

async function findByEmail(q, email) {
  const { rows } = await q.query(
    'SELECT id, email, display_name, password_hash FROM users WHERE email = $1',
    [email],
  );
  return rows[0] ?? null;
}

// Нарушено UNIQUE(email) стига до сервиза като грешка с code '23505'.
async function insert(q, { email, passwordHash, displayName }) {
  const { rows } = await q.query(
    'INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id, email, display_name',
    [email, passwordHash, displayName],
  );
  return rows[0];
}

module.exports = { findByEmail, insert };
