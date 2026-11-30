'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app');

const config = Object.freeze({ databaseUrl: 'postgres://unused/db', port: 3000, isProduction: false });
let server;
let base;

before(async () => {
  // db: null — ако някой маршрут от Фаза 1 опита да ползва базата, тестът пада.
  server = createApp({ config, db: null }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

test('GET /health -> 200 {"status":"ok"} без заявка към базата', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('GET / сервира public/index.html', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /<html lang="bg">/);
});

test('непознат адрес под /api -> 404 JSON с изречение', async () => {
  const res = await fetch(`${base}/api/nyama-takuv`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal((await res.json()).error, 'Няма такъв адрес.');
});

test('невалиден JSON в тялото -> 400 JSON с изречение, без stack trace', async () => {
  const res = await fetch(`${base}/api/nyama-takuv`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":',
  });
  assert.equal(res.status, 400);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), { error: 'Невалиден JSON в тялото на заявката.' });
  assert.doesNotMatch(text, /SyntaxError|\bat\s/);
});

test('тяло над 100 KB -> 413 JSON с изречение', async () => {
  const res = await fetch(`${base}/api/nyama-takuv`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ x: 'a'.repeat(110 * 1024) }),
  });
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: 'Тялото на заявката е твърде голямо.' });
});
