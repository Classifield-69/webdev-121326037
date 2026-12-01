'use strict';
// Логиката на картите на /events.html без DOM: текстът за места (AC-2), кой бутон се показва
// и обновяването на картата от отговора на 201 без презареждане (AC-6).
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

const load = (name) => import(pathToFileURL(path.join(__dirname, '..', '..', 'public', 'js', name)).href);

let app;
let cards;
let api;
before(async () => {
  app = await startApp();
  cards = await load('cards.js');
  api = await load('api.js');
});
after(() => app.stop());

const ev = (over = {}) => ({ id: 1, club_id: 7, title: 'Т', capacity: 10, free_seats: 3, is_registered: false, ...over });

test('AC-2 текстът за места е „Свободни места: X от Y“', () => {
  assert.equal(cards.seatsText(ev({ free_seats: 3, capacity: 10 })), 'Свободни места: 3 от 10');
  assert.equal(cards.seatsText(ev({ free_seats: 0, capacity: 1 })), 'Свободни места: 0 от 1');
});

test('бутонът на картата: записан -> cancel, без членство -> join, пълно -> full, иначе register', () => {
  assert.equal(cards.cardAction(ev({ is_registered: true, free_seats: 0 }), 'member'), 'cancel');
  assert.equal(cards.cardAction(ev(), null), 'join');
  assert.equal(cards.cardAction(ev(), undefined), 'join');
  assert.equal(cards.cardAction(ev({ free_seats: 0 }), 'member'), 'full');
  assert.equal(cards.cardAction(ev(), 'member'), 'register');
  assert.equal(cards.cardAction(ev(), 'organizer'), 'register');
  assert.equal(cards.canEdit('organizer'), true);
  assert.equal(cards.canEdit('member'), false);
  assert.equal(cards.canEdit(null), false);
});

test('rolesByClub прави от /api/clubs речник club_id -> my_role', () => {
  const roles = cards.rolesByClub([{ id: 1, my_role: 'member' }, { id: 2, my_role: null }, { id: 3, my_role: 'organizer' }]);
  assert.equal(roles.get(1), 'member');
  assert.equal(roles.get(2), null);
  assert.equal(roles.get(3), 'organizer');
  assert.equal(cards.organizesAny([{ my_role: 'member' }, { my_role: 'organizer' }]), true);
  assert.equal(cards.organizesAny([{ my_role: 'member' }, { my_role: null }]), false);
});

test('AC-6 член се записва през api.js -> 201, а картата показва X-1 свободни места без нова заявка за списъка', async () => {
  const club = await f.createClub(app.db);
  const owner = await f.createUser(app.db);
  const me = await f.createUser(app.db);
  await f.addMember(app.db, owner.id, club.id, 'organizer');
  await f.addMember(app.db, me.id, club.id);
  const eventId = await f.createEvent(app.db, { clubId: club.id, createdBy: owner.id, startsAt: new Date(Date.now() + f.DAY), capacity: 5 });
  const token = await f.createSession(app.db, me.id);
  const requests = [];
  const client = api.createApi({
    fetch: (p, init) => {
      requests.push(`${init.method} ${p}`);
      return fetch(`${app.base}${p}`, { ...init, headers: { ...init.headers, cookie: `sid=${token}` } });
    },
  });

  const { events: list } = await client.get(`/api/events?club_id=${club.id}`);
  assert.equal(cards.seatsText(list[0]), 'Свободни места: 5 от 5');

  const { event: updated } = await client.post(`/api/events/${eventId}/registrations`);
  const after = cards.replaceEvent(list, updated);

  assert.equal(after[0].free_seats, 4);
  assert.equal(after[0].is_registered, true);
  assert.equal(cards.seatsText(after[0]), 'Свободни места: 4 от 5');
  assert.equal(cards.cardAction(after[0], 'member'), 'cancel');
  assert.deepEqual(requests, [`GET /api/events?club_id=${club.id}`, `POST /api/events/${eventId}/registrations`]);
  const { rows } = await app.db.query('SELECT 1 FROM registrations WHERE user_id = $1 AND event_id = $2', [me.id, eventId]);
  assert.equal(rows.length, 1);
});

test('AC-6 replaceEvent сменя само картата със същото id и не променя стария списък', () => {
  const list = [ev({ id: 1 }), ev({ id: 2, free_seats: 9 })];
  const next = cards.replaceEvent(list, ev({ id: 2, free_seats: 8, is_registered: true }));
  assert.equal(next[0], list[0]);
  assert.equal(next[1].free_seats, 8);
  assert.equal(list[1].free_seats, 9);
});

test('AC-11 след отписване (204) картата освобождава едно място, но не повече от капацитета', () => {
  const list = [ev({ id: 1, free_seats: 2, capacity: 3, is_registered: true }), ev({ id: 2 })];
  const next = cards.afterCancel(list, 1);
  assert.equal(next[0].free_seats, 3);
  assert.equal(next[0].is_registered, false);
  assert.equal(next[1], list[1]);
  assert.equal(cards.afterCancel([ev({ free_seats: 3, capacity: 3, is_registered: true })], 1)[0].free_seats, 3);
});

test('AC-11 на „Моите записвания“ отписаното събитие изчезва от списъка, останалите остават', () => {
  const list = [ev({ id: 1, is_registered: true }), ev({ id: 2, is_registered: true })];
  assert.deepEqual(cards.removeEvent(list, 1).map((e) => e.id), [2]);
  assert.equal(list.length, 2);
});

test('replaceClub сменя клуба след присъединяване, без да пипа другите', () => {
  const clubs = [{ id: 1, my_role: null }, { id: 2, my_role: null }];
  const next = cards.replaceClub(clubs, { id: 2, my_role: 'member' });
  assert.equal(next[1].my_role, 'member');
  assert.equal(next[0], clubs[0]);
  assert.equal(clubs[1].my_role, null);
});

test('formatStart показва датата и часа на български в дадената часова зона', async () => {
  const { formatStart } = await load('format.js');
  const text = formatStart('2026-12-18T17:30:00Z', { timeZone: 'Europe/Sofia' });
  assert.match(text, /18/);
  assert.match(text, /декември/);
  assert.match(text, /19:30/);
});
