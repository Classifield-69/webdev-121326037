'use strict';
// SQL за таблицата sessions. Тук идва само хешът на токена, никога самият токен.

async function insert(q, { userId, tokenHash, expiresAt }) {
  await q.query(
    'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash, expiresAt],
  );
}

async function findUserByTokenHash(q, tokenHash) {
  const { rows } = await q.query(
    `SELECT u.id, u.email, u.display_name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

async function deleteByTokenHash(q, tokenHash) {
  await q.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

module.exports = { insert, findUserByTokenHash, deleteByTokenHash };
