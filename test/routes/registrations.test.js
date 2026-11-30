'use strict';
// HTTP слоят за записване/отписване и /api/me/registrations.
// Правилата са тествани подробно в test/services/registrationService.test.js.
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

const inDays = (d) => new Date(Date.now() + d * f.DAY);

async function setup({ capacity = 5, startsAt = inDays(3) } = {}) {
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const member = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id);
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt, capacity });
  return { club, organizer, member, id, token: await f.createSession(db, member.id) };
}
const registerVia = (id, token) => app.call('POST', `/api/events/${id}/registrations`, { token, body: {} });
const cancelVia = (id, token) => app.call('DELETE', `/api/events/${id}/registrations/me`, { token });

test('AC-6 POST /api/events/:id/registrations -> 201 { event } с намалени free_seats и ред в registrations', async () => {
  const { member, id, token } = await setup({ capacity: 5 });
  const res = await registerVia(id, token);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['event']);
  assert.equal(body.event.free_seats, 4);
  assert.equal(body.event.is_registered, true);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM registrations WHERE user_id = $1 AND event_id = $2',
    [member.id, id]), 1);
});

test('AC-6 POST без тяло, но с Content-Type: application/json също записва', async () => {
  const { id, token } = await setup();
  const res = await app.call('POST', `/api/events/${id}/registrations`, { token,
    headers: { 'content-type': 'application/json' } });
  assert.equal(res.status, 201);
});

test('AC-7 пълно събитие -> 409 { error: „Събитието е пълно.“ } и няма нов ред', async () => {
  const { organizer, id, token } = await setup({ capacity: 1 });
  await f.register(db, organizer.id, id);
  const res = await registerVia(id, token);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'Събитието е пълно.' });
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-8 повторно записване -> 409 { error: „Вече си записан за това събитие.“ }', async () => {
  const { id, token } = await setup();
  assert.equal((await registerVia(id, token)).status, 201);
  const res = await registerVia(id, token);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'Вече си записан за това събитие.' });
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-9 започнало събитие -> 409 { error: „Събитието вече е започнало.“ }', async () => {
  const { id, token } = await setup({ startsAt: inDays(-1) });
  const res = await registerVia(id, token);
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'Събитието вече е започнало.' });
});

test('AC-10 клуб, на който не си член -> 403 { error: „Присъедини се към клуба, за да се запишеш.“ }', async () => {
  const { id } = await setup();
  const stranger = await f.createUser(db);
  const res = await registerVia(id, await f.createSession(db, stranger.id));
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'Присъедини се към клуба, за да се запишеш.' });
  assert.equal(await f.registrationsOf(db, id), 0);
});

test('AC-11 DELETE /api/events/:id/registrations/me -> 204 без тяло, редът изчезва и мястото се освобождава', async () => {
  const { member, id, token } = await setup({ capacity: 2 });
  await registerVia(id, token);
  const res = await cancelVia(id, token);
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  assert.equal(await f.registrationsOf(db, id), 0);
  const after = await app.call('GET', `/api/events/${id}`, { token });
  const { event } = await after.json();
  assert.equal(event.free_seats, 2);
  assert.equal(event.is_registered, false);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM registrations WHERE user_id = $1', [member.id]), 0);
});

test('AC-11 отписване без записване -> 404 { error: „Не си записан за това събитие.“ }', async () => {
  const { id, token } = await setup();
  const res = await cancelVia(id, token);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Не си записан за това събитие.' });
});

test('нечислово или несъществуващо id при записване и отписване -> 404 „Няма такова събитие.“', async () => {
  const { token } = await setup();
  for (const bad of ['abc', '2147483647']) {
    for (const res of [await registerVia(bad, token), await cancelVia(bad, token)]) {
      assert.equal(res.status, 404, bad);
      assert.deepEqual(await res.json(), { error: 'Няма такова събитие.' });
    }
  }
});

test('GET /api/me/registrations -> 200 { events } само с моите предстоящи записвания', async () => {
  const { club, organizer, member, id, token } = await setup();
  const other = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(1) });
  await f.register(db, member.id, id);
  await f.register(db, organizer.id, other);
  const res = await app.call('GET', '/api/me/registrations', { token });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['events']);
  assert.deepEqual(body.events.map((e) => e.id), [id]);
});

test('гост -> 401 за записване, отписване и /api/me/registrations', async () => {
  const { id } = await setup();
  for (const res of [
    await registerVia(id, null), await cancelVia(id, null), await app.call('GET', '/api/me/registrations'),
  ]) {
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'Влез в профила си.' });
  }
  assert.equal(await f.registrationsOf(db, id), 0);
});

test('POST за записване без JSON -> 415', async () => {
  const { id, token } = await setup();
  const res = await app.call('POST', `/api/events/${id}/registrations`, { token });
  assert.equal(res.status, 415);
  assert.equal(await f.registrationsOf(db, id), 0);
});
