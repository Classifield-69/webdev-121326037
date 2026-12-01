'use strict';
// SQL за таблицата tags (затворен списък от seed).

// Редовете (id, name) за дадените имена; непознатите просто липсват в резултата.
async function findByNames(q, names) {
  const { rows } = await q.query('SELECT id, name FROM tags WHERE name = ANY($1::text[])', [names]);
  return rows;
}

// Всички имена в реда на добавяне (реда в seed): списъкът за модела и за резервната чернова.
async function listNames(q) {
  const { rows } = await q.query('SELECT name FROM tags ORDER BY id');
  return rows.map((r) => r.name);
}

module.exports = { findByNames, listNames };
