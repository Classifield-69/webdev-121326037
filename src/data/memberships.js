'use strict';
// SQL за таблицата club_memberships (членство и роля в клуба).

async function findRole(q, userId, clubId) {
  const { rows } = await q.query(
    'SELECT role FROM club_memberships WHERE user_id = $1 AND club_id = $2', [userId, clubId]);
  return rows[0]?.role ?? null;
}

// Организатор ли е на поне един клуб (правото за чернова, SPEC: MCP tools → draft_event).
async function isOrganizerOfAny(q, userId) {
  const { rows } = await q.query(
    "SELECT EXISTS (SELECT 1 FROM club_memberships WHERE user_id = $1 AND role = 'organizer') AS ok", [userId]);
  return rows[0].ok === true;
}

// Връща true, ако е добавен нов ред; false, ако потребителят вече членува (с каквато и да е роля).
async function insertMember(q, userId, clubId) {
  const { rows } = await q.query(
    `INSERT INTO club_memberships (user_id, club_id, role) VALUES ($1, $2, 'member')
     ON CONFLICT (user_id, club_id) DO NOTHING RETURNING user_id`,
    [userId, clubId]);
  return rows.length === 1;
}

// За scripts/make-organizer.js (вариант A от Фаза 2: организатора назначава авторът).
// Няма HTTP или MCP път дотук. Връща 'promoted' | 'already' | 'no_user' | 'no_club'.
async function makeOrganizer(db, email, clubName) {
  return db.tx(async (t) => {
    const user = (await t.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
    if (!user) return 'no_user';
    const club = (await t.query('SELECT id FROM clubs WHERE name = $1', [clubName])).rows[0];
    if (!club) return 'no_club';
    const { rows } = await t.query(
      `INSERT INTO club_memberships (user_id, club_id, role) VALUES ($1, $2, 'organizer')
       ON CONFLICT (user_id, club_id) DO UPDATE SET role = 'organizer'
         WHERE club_memberships.role <> 'organizer'
       RETURNING user_id`,
      [user.id, club.id]);
    return rows.length === 1 ? 'promoted' : 'already';
  });
}

module.exports = { findRole, isOrganizerOfAny, insertMember, makeOrganizer };
