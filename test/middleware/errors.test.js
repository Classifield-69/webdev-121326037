'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const { notFound, errorHandler } = require('../../src/middleware/errors');

async function serve(app, t) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((r) => server.close(r)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('неочаквана грешка -> 500 с общо изречение; детайлът е само в лога на сървъра', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const app = express();
  app.get('/boom', () => { throw new Error('таен детайл'); });
  app.use(errorHandler);
  const res = await fetch(`${await serve(app, t)}/boom`);
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), { error: 'Нещо се обърка на сървъра. Опитай отново.' });
  assert.ok(!text.includes('таен детайл'));
  assert.equal(logged.mock.callCount(), 1);
});

test('друга 4xx грешка от Express -> същият статус и общо изречение', async (t) => {
  const app = express();
  app.get('/bad', (req, res, next) => next(Object.assign(new Error('x'), { status: 415 })));
  app.use(errorHandler);
  const res = await fetch(`${await serve(app, t)}/bad`);
  assert.equal(res.status, 415);
  assert.deepEqual(await res.json(), { error: 'Невалидна заявка.' });
});

test('notFound -> 404 {"error":"Няма такъв адрес."}', async (t) => {
  const app = express();
  app.use(notFound);
  const res = await fetch(`${await serve(app, t)}/x`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Няма такъв адрес.' });
});
