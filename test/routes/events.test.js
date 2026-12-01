'use strict';
// HTTP слоят за събития: статуси, форма на отговора и превод на грешките от eventService.
// Правилата са тествани подробно в test/services/eventService.test.js.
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
  await f.createTag(db, 'спорт');
});
after(() => app.stop());

const inDays = (d) => new Date(Date.now() + d * f.DAY);

async function setup() {
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const member = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id, 'member');
  return {
    club, organizer, member,
    orgToken: await f.createSession(db, organizer.id),
    memberToken: await f.createSession(db, member.id),
  };
}
const valid = (over = {}) => ({
  title: 'Лекция', summary: 'Кратко резюме', tags: ['спорт'], starts_at: inDays(10).toISOString(),
  place: 'Зала 1', capacity: 30, ...over,
});

test('AC-2 GET /api/events -> 200 { events } само с бъдещите, по начало, със свободни места', async () => {
  const { club, organizer, member, memberToken } = await setup();
  const later = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(3), capacity: 4,
    tags: ['спорт'] });
  const sooner = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(1) });
  await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(-1) });
  await f.register(db, member.id, later);

  const res = await app.call('GET', `/api/events?upcoming=1&club_id=${club.id}`, { token: memberToken });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['events']);
  assert.deepEqual(body.events.map((e) => e.id), [sooner, later]);
  const e = body.events[1];
  assert.equal(e.club_name, club.name);
  const { rows } = await db.query('SELECT starts_at FROM events WHERE id = $1', [later]);
  assert.equal(e.starts_at, new Date(rows[0].starts_at).toISOString());   // ISO низ в UTC
  assert.deepEqual(e.tags, ['спорт']);
  assert.equal(e.capacity, 4);
  assert.equal(e.free_seats, 3);
  assert.equal(e.is_registered, true);
  assert.equal('description' in e, false);
});

test('AC-2 GET /api/events?limit=1 връща едно; невалидни club_id и limit -> 400 с изречение', async () => {
  const { club, organizer, memberToken } = await setup();
  await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(1) });
  await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(2) });
  const one = await app.call('GET', `/api/events?club_id=${club.id}&limit=1`, { token: memberToken });
  assert.equal((await one.json()).events.length, 1);

  for (const [query, error] of [
    ['club_id=abc', 'Невалиден клуб.'],
    ['club_id=', 'Невалиден клуб.'],
    ['club_id=1&club_id=2', 'Невалиден клуб.'],
    ['limit=0', 'Броят трябва да е цяло число от 1 до 50.'],
    ['limit=51', 'Броят трябва да е цяло число от 1 до 50.'],
    ['limit=1.5', 'Броят трябва да е цяло число от 1 до 50.'],
  ]) {
    const res = await app.call('GET', `/api/events?${query}`, { token: memberToken });
    assert.equal(res.status, 400, query);
    assert.deepEqual(await res.json(), { error }, query);
  }
});

test('гост -> 401 за всички маршрути на събития', async () => {
  for (const [method, path, body] of [
    ['GET', '/api/events'], ['GET', '/api/events/1'], ['POST', '/api/events', valid({ club_id: 1 })],
    ['PATCH', '/api/events/1', { title: 'x' }],
  ]) {
    const res = await app.call(method, path, { body });
    assert.equal(res.status, 401, `${method} ${path}`);
    assert.deepEqual(await res.json(), { error: 'Влез в профила си.' });
  }
});

test('GET /api/events/:id -> 200 { event } с описание; несъществуващо или нечислово id -> 404', async () => {
  const { club, organizer, memberToken } = await setup();
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(1) });
  const res = await app.call('GET', `/api/events/${id}`, { token: memberToken });
  assert.equal(res.status, 200);
  const { event } = await res.json();
  assert.equal(event.id, id);
  assert.equal(event.description, 'Описание');
  for (const bad of ['2147483647', 'abc', '1e3', '-1', '99999999999999999999']) {
    const r = await app.call('GET', `/api/events/${bad}`, { token: memberToken });
    assert.equal(r.status, 404, bad);
    assert.deepEqual(await r.json(), { error: 'Няма такова събитие.' });
  }
});

test('AC-12 POST /api/events от организатор -> 201 { event } и ред в events с club_id и created_by', async () => {
  const { club, organizer, orgToken } = await setup();
  const res = await app.call('POST', '/api/events', { token: orgToken, body: valid({ club_id: club.id }) });
  assert.equal(res.status, 201);
  const { event } = await res.json();
  assert.equal(event.title, 'Лекция');
  assert.equal(event.free_seats, 30);
  const { rows } = await db.query('SELECT club_id, created_by FROM events WHERE id = $1', [event.id]);
  assert.deepEqual(rows, [{ club_id: club.id, created_by: organizer.id }]);
});

test('AC-12 POST /api/events: член -> 403, лоши полета -> 400, без JSON -> 415, без club_id -> 400', async () => {
  const { club, orgToken, memberToken } = await setup();
  const forbidden = await app.call('POST', '/api/events', { token: memberToken, body: valid({ club_id: club.id }) });
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { error: 'Само организатор на клуба може да създава събития.' });

  const bad = await app.call('POST', '/api/events', { token: orgToken, body: valid({ club_id: club.id, capacity: 1001 }) });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'Броят места трябва да е цяло число от 1 до 1000.' });

  const noClub = await app.call('POST', '/api/events', { token: orgToken, body: valid() });
  assert.equal(noClub.status, 400);
  assert.deepEqual(await noClub.json(), { error: 'Избери клуб.' });

  const array = await app.call('POST', '/api/events', { token: orgToken, body: [] });
  assert.equal(array.status, 400);
  assert.deepEqual(await array.json(), { error: 'Избери клуб.' });

  const form = await app.call('POST', '/api/events', { token: orgToken,
    headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(form.status, 415);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM events WHERE club_id = $1', [club.id]), 0);
});

test('AC-18 PATCH /api/events/:id: организатор -> 200, член -> 403, капацитет под записаните -> 409', async () => {
  const { club, organizer, member, orgToken, memberToken } = await setup();
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(5), capacity: 3 });
  await f.register(db, member.id, id);
  await f.register(db, organizer.id, id);

  const ok = await app.call('PATCH', `/api/events/${id}`, { token: orgToken, body: { title: 'Преименувано' } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).event.title, 'Преименувано');

  const forbidden = await app.call('PATCH', `/api/events/${id}`, { token: memberToken, body: { title: 'Хак' } });
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { error: 'Само организатор на клуба може да редактира събитието.' });

  const below = await app.call('PATCH', `/api/events/${id}`, { token: orgToken, body: { capacity: 1 } });
  assert.equal(below.status, 409);
  assert.deepEqual(await below.json(), { error: 'Капацитетът не може да е по-малък от броя на записаните.' });

  const { rows } = await db.query('SELECT title, capacity FROM events WHERE id = $1', [id]);
  assert.deepEqual(rows, [{ title: 'Преименувано', capacity: 3 }]);

  const missing = await app.call('PATCH', '/api/events/abc', { token: orgToken, body: { title: 'x' } });
  assert.equal(missing.status, 404);
});
