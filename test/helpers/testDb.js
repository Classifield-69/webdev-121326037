'use strict';
const { PGlite } = require('@electric-sql/pglite');
const { createDb } = require('../../src/data/db');
const { runMigrations } = require('../../src/data/migrate');

// Нова празна база в паметта с всички миграции от migrations/.
async function newTestDb() {
  const pglite = new PGlite();
  const db = createDb({ pglite });
  await runMigrations(db);
  return { db, close: () => pglite.close() };
}

module.exports = { newTestDb };
