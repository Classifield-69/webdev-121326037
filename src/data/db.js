'use strict';
// Единственият вход към базата. pg.Pool в продукция и локално, PGlite в тестовете.
// Само src/data/ пише SQL; сервизите получават query/tx оттук.

function createDb({ pool, pglite, log = console.error } = {}) {
  if (pglite) {
    const wrap = (c) => ({ query: (text, params) => c.query(text, params), exec: (sql) => c.exec(sql) });
    return {
      ...wrap(pglite),
      tx: (fn) => pglite.transaction((t) => fn(wrap(t))),
      close: () => pglite.close(),
    };
  }
  if (pool) {
    // Neon затваря неактивните връзки, когато заспи; pg.Pool тогава излъчва 'error'.
    // Без слушател това е необработена грешка и процесът пада. Пулът сам отваря нова връзка
    // при следващата заявка, затова само записваме съобщението (никога адреса на базата).
    pool.on('error', (err) => log(`Връзка от пула към базата прекъсна: ${err.message}`));
    const wrap = (c) => ({ query: (text, params) => c.query(text, params), exec: (sql) => c.query(sql) });
    return {
      ...wrap(pool),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn(wrap(client));
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }
  throw new Error('createDb: подай pool (pg) или pglite.');
}

// Продукция и локално: DATABASE_URL идва само от средата (.env или Render).
function createPgDb(databaseUrl) {
  const { Pool } = require('pg');
  return createDb({ pool: new Pool({ connectionString: databaseUrl }) });
}

module.exports = { createDb, createPgDb };
