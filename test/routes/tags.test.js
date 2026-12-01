'use strict';
// GET /api/tags: затвореният списък с тагове за формата на събитие.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

let app;
before(async () => { app = await startApp(); });
after(() => app.stop());

test('GET /api/tags -> 200 { tags: [имена] } за вписан потребител', async () => {
  await f.createTag(app.db, 'турнир');
  const user = await f.createUser(app.db);
  const res = await app.call('GET', '/api/tags', { token: await f.createSession(app.db, user.id) });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['tags']);
  assert.ok(body.tags.includes('турнир'));
});

test('GET /api/tags без сесия -> 401 с изречение', async () => {
  const res = await app.call('GET', '/api/tags');
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'Влез в профила си.' });
});
