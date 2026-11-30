'use strict';
// Входна точка: `npm start` (зарежда .env с --env-file-if-exists) или `node src/server.js` в Render.
const { loadConfig, ConfigError } = require('./config');
const { createPgDb } = require('./data/db');
const { createApp } = require('./app');

function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(err.message);
    process.exitCode = 1;
    return;
  }

  // pg.Pool не се свързва преди първата заявка, затова стартът не зависи от това дали Neon е буден.
  const db = createPgDb(config.databaseUrl);
  const server = createApp({ config, db }).listen(config.port, () => {
    console.log(`Слуша на http://localhost:${config.port}`);
  });

  server.on('error', async (err) => {
    console.error(`Не мога да слушам на порт ${config.port}: ${err.message}`);
    process.exitCode = 1;
    await db.close().catch(() => {});
  });

  // Render праща SIGTERM при redeploy: спираме новите връзки, изчакваме текущите, затваряме пула.
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: спирам…`);
    server.close(async () => {
      try {
        await db.close();
      } catch (err) {
        console.error(`Грешка при затваряне на базата: ${err.message}`);
        process.exitCode = 1;
      }
    });
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main();
