'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

let app;
let db;
before(async () => {
  app = await startApp();
  ({ db } = app);
});
after(() => app.stop());

test('GET /api/clubs -> 200 { clubs } с my_role на вписания потребител', async () => {
  const user = await f.createUser(db);
  const token = await f.createSession(db, user.id);
  const mine = await f.createClub(db);
  const other = await f.createClub(db);
  await f.addMember(db, user.id, mine.id, 'organizer');

  const res = await app.call('GET', '/api/clubs', { token });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['clubs']);
  const byId = new Map(body.clubs.map((c) => [c.id, c.my_role]));
  assert.equal(byId.get(mine.id), 'organizer');
  assert.equal(byId.get(other.id), null);
});

test('POST /api/clubs/:id/members -> 201 { club }; повторно -> 409; липсващ или нечислов клуб -> 404', async () => {
  const user = await f.createUser(db);
  const token = await f.createSession(db, user.id);
  const club = await f.createClub(db);

  const res = await app.call('POST', `/api/clubs/${club.id}/members`, { token, body: {} });
  assert.equal(res.status, 201);
  const { club: joined } = await res.json();
  assert.equal(joined.id, club.id);
  assert.equal(joined.my_role, 'member');

  const again = await app.call('POST', `/api/clubs/${club.id}/members`, { token, body: {} });
  assert.equal(again.status, 409);
  assert.deepEqual(await again.json(), { error: 'Вече си член на този клуб.' });

  for (const bad of ['2147483647', 'abc']) {
    const r = await app.call('POST', `/api/clubs/${bad}/members`, { token, body: {} });
    assert.equal(r.status, 404, bad);
    assert.deepEqual(await r.json(), { error: 'Няма такъв клуб.' });
  }
});

test('гост -> 401 за /api/clubs', async () => {
  const club = await f.createClub(db);
  for (const [method, path] of [['GET', '/api/clubs'], ['POST', `/api/clubs/${club.id}/members`]]) {
    const res = await app.call(method, path, { body: method === 'POST' ? {} : undefined });
    assert.equal(res.status, 401, path);
  }
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM club_memberships WHERE club_id = $1', [club.id]), 0);
});
