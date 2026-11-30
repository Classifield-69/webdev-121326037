'use strict';
const { createPgDb } = require('../src/data/db');
const { runSeed } = require('../src/data/seed');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Липсва DATABASE_URL. Сложи го в .env (локално) или в настройките на хостинга.');
    process.exitCode = 1;
    return;
  }
  const db = createPgDb(url);
  try {
    const { clubs, tags } = await runSeed(db);
    console.log(`Добавени: ${clubs} клуба, ${tags} тага.`);
  } finally {
    await db.close();
  }
}

// Само съобщението, никога адреса на базата. Пуска се след npm run migrate.
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
