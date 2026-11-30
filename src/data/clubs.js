'use strict';
// SQL за таблицата clubs. `q` е db или транзакцията от db.tx(...).

// Всички клубове с ролята на потребителя в тях (null, ако не членува).
async function listWithRole(q, userId) {
  const { rows } = await q.query(
    `SELECT c.id, c.name, c.description, m.role AS my_role
       FROM clubs c
       LEFT JOIN club_memberships m ON m.club_id = c.id AND m.user_id = $1
      ORDER BY c.name, c.id`,
    [userId]);
  return rows;
}

async function findWithRole(q, clubId, userId) {
  const { rows } = await q.query(
    `SELECT c.id, c.name, c.description, m.role AS my_role
       FROM clubs c
       LEFT JOIN club_memberships m ON m.club_id = c.id AND m.user_id = $2
      WHERE c.id = $1`,
    [clubId, userId]);
  return rows[0] ?? null;
}

module.exports = { listWithRole, findWithRole };
