'use strict';
// POST /api/events/draft (C3). Правилата са в test/services/draftService.test.js;
// тук — статусите, формата на отговора и че фалшивият модел стига до сервиза.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

const TEXT = 'Шахматен турнир за начинаещи в петък вечер';
// Отказ на клиента за модела: draftService чете само reason (както при ModelError).
const modelFailure = (reason) => Object.assign(new Error(reason), { reason });

// Моделът се сменя между тестовете през next.
let next = null;
const model = { draft: async () => { if (next instanceof Error) throw next; return next; } };

let app;
let db;
let organizerToken;
let memberToken;
before(async () => {
  app = await startApp({ model });
  ({ db } = app);
  for (const tag of ['турнир', 'спорт', 'музика']) await f.createTag(db, tag);
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const member = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id);
  organizerToken = await f.createSession(db, organizer.id);
  memberToken = await f.createSession(db, member.id);
});
after(() => app.stop());

const draftVia = (token, body) => app.call('POST', '/api/events/draft', { token, body });

test('AC-19 моделът отговаря -> 200 { draft, source: "model" }, непознатите тагове са махнати, нищо не е записано', async () => {
  next = { title: 'Шахматен турнир', summary: 'Турнир за начинаещи.', tags: ['турнир', 'шах'] };
  const events = await f.count(db, 'SELECT count(*) AS n FROM events');
  const res = await draftVia(organizerToken, { text: TEXT });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    draft: { title: 'Шахматен турнир', summary: 'Турнир за начинаещи.', tags: ['турнир'] },
    source: 'model',
  });
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM events'), events);
});

test('AC-19 таймаут или 429 от модела -> 200 с source "fallback" и тагове само от tags', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const reason of ['timeout', 'rate_limited']) {
    next = modelFailure(reason);
    const res = await draftVia(organizerToken, { text: TEXT });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.source, 'fallback');
    assert.equal(body.draft.title, 'Шахматен турнир за начинаещи в петък');
    assert.equal(body.draft.summary, TEXT);
    assert.deepEqual(body.draft.tags, ['турнир']);
  }
});

test('AC-19 член, който не е организатор -> 403 с изречение', async () => {
  const res = await draftVia(memberToken, { text: TEXT });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'Само организатор на клуб може да прави чернови.' });
});

test('AC-19 без вход -> 401', async () => {
  const res = await draftVia(null, { text: TEXT });
  assert.equal(res.status, 401);
});

test('AC-19 описание над 300 знака или без text -> 400 с изречение', async () => {
  for (const body of [{ text: 'а'.repeat(301) }, {}]) {
    const res = await draftVia(organizerToken, body);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Опиши събитието с едно изречение до 300 знака.' });
  }
});
