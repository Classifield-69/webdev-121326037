'use strict';
// Приложението на случаен порт срещу PGlite и fetch с бисквитка sid.
const { once } = require('node:events');
const { newTestDb } = require('./testDb');
const { createApp } = require('../../src/app');

const config = Object.freeze({ databaseUrl: 'postgres://unused/db', port: 3000, isProduction: false });

// model: фалшив клиент за модела (undefined -> от config, т.е. без модел). config: допълнения към тестовия config.
async function startApp({ model, config: extra = {} } = {}) {
  const { db, close } = await newTestDb();
  const server = createApp({ config: { ...config, ...extra }, db, model }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  // token: стойността на sid или null за гост. body: обект -> JSON с правилната заглавка.
  const call = (method, path, { token = null, body, headers = {} } = {}) => fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { cookie: `sid=${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const stop = async () => {
    await new Promise((r) => server.close(r));
    await close();
  };
  return { db, base, call, stop };
}

module.exports = { startApp };
