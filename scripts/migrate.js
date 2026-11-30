'use strict';
const { createPgDb } = require('../src/data/db');
const { runMigrations } = require('../src/data/migrate');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Липсва DATABASE_URL. Сложи го в .env (локално) или в настройките на хостинга.');
    process.exitCode = 1;
    return;
  }
  const db = createPgDb(url);
  try {
    const applied = await runMigrations(db);
    console.log(applied.length ? `Приложени: ${applied.join(', ')}` : 'Няма нови миграции.');
  } finally {
    await db.close();
  }
}

// Само съобщението, никога адреса на базата.
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
