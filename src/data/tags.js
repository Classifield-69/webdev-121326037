'use strict';
// SQL за таблицата tags (затворен списък от seed).

// Редовете (id, name) за дадените имена; непознатите просто липсват в резултата.
async function findByNames(q, names) {
  const { rows } = await q.query('SELECT id, name FROM tags WHERE name = ANY($1::text[])', [names]);
  return rows;
}

module.exports = { findByNames };
