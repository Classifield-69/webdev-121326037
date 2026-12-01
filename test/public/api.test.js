'use strict';
// AC-17: public/js/api.js превръща всяка грешка (4xx, 5xx, мрежа, таймаут, тяло, което не е JSON)
// в изречение на български — никога суров JSON. Първо срещу истинското приложение, после с фалшив fetch.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

const load = (name) => import(pathToFileURL(path.join(__dirname, '..', '..', 'public', 'js', name)).href);

let app;
let api;
before(async () => {
  app = await startApp();
  api = await load('api.js');
});
after(() => app.stop());

// fetch на браузъра с бисквитка: път спрямо сайта и sid, както би го пратил браузърът.
const browserFetch = (token) => (p, init) => fetch(`${app.base}${p}`, {
  ...init, headers: { ...init.headers, ...(token ? { cookie: `sid=${token}` } : {}) },
});

const looksLikeJson = (s) => /^\s*[[{]/.test(s) || s.includes('"error"');

async function fullEvent() {
  const club = await f.createClub(app.db);
  const owner = await f.createUser(app.db);
  const me = await f.createUser(app.db);
  await f.addMember(app.db, owner.id, club.id, 'organizer');
  await f.addMember(app.db, me.id, club.id);
  const eventId = await f.createEvent(app.db, {
    clubId: club.id, createdBy: owner.id, startsAt: new Date(Date.now() + f.DAY), capacity: 1,
  });
  await f.register(app.db, owner.id, eventId);
  return { eventId, token: await f.createSession(app.db, me.id) };
}

test('AC-17 409 от API-то (пълно събитие) -> ApiError със същото изречение като сървъра', async () => {
  const { eventId, token } = await fullEvent();
  const client = api.createApi({ fetch: browserFetch(token) });
  await assert.rejects(client.post(`/api/events/${eventId}/registrations`), (err) => {
    assert.ok(err instanceof api.ApiError);
    assert.equal(err.status, 409);
    assert.equal(err.message, 'Събитието е пълно.');
    return true;
  });
});

test('AC-17 401 -> изречението „Влез в профила си.“ и onUnauthorized се вика; с redirectOn401: false — не', async () => {
  let calls = 0;
  const client = api.createApi({ fetch: browserFetch(null), onUnauthorized: () => { calls += 1; } });
  await assert.rejects(client.get('/api/events'), { message: 'Влез в профила си.', status: 401 });
  assert.equal(calls, 1);
  await assert.rejects(client.post('/api/auth/login', { email: 'няма@example.com', password: 'грешна-парола' }, { redirectOn401: false }),
    { message: 'Грешен имейл или парола.', status: 401 });
  assert.equal(calls, 1);
});

test('AC-17 404 и 400 от сървъра -> изречението от тялото; POST праща JSON (няма 415)', async () => {
  const user = await f.createUser(app.db);
  const client = api.createApi({ fetch: browserFetch(await f.createSession(app.db, user.id)) });
  await assert.rejects(client.get('/api/няма-такъв'), { message: 'Няма такъв адрес.', status: 404 });
  await assert.rejects(client.post('/api/events/999999/registrations'), { message: 'Няма такова събитие.', status: 404 });
  await assert.rejects(client.get('/api/events?limit=0'), (err) => err.status === 400 && !looksLikeJson(err.message));
});

test('AC-17 успех: 2xx връща обекта, 204 връща null', async () => {
  const user = await f.createUser(app.db);
  const client = api.createApi({ fetch: browserFetch(await f.createSession(app.db, user.id)) });
  assert.deepEqual(Object.keys(await client.get('/api/events')), ['events']);
  assert.equal(await client.post('/api/auth/logout'), null);
});

// Фалшив fetch за случаите, които истинският сървър не дава лесно.
const reply = (status, body, type = 'application/json') => async () => new Response(
  typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });

test('AC-17 5xx без изречение, HTML страница от прокси или празно тяло -> общо изречение, не JSON и не HTML', async () => {
  const cases = [
    [reply(502, '<html><body>Bad Gateway</body></html>', 'text/html'), api.MESSAGES.server],
    [reply(500, '{"error":', 'application/json'), api.MESSAGES.server],
    [reply(503, {}), api.MESSAGES.server],
    [reply(400, { error: '' }), api.MESSAGES.request],
    [reply(422, { error: { detail: 'x' } }), api.MESSAGES.request],
    [reply(400, { error: '{"raw":"json"}' }), api.MESSAGES.request],
  ];
  for (const [fetchFn, expected] of cases) {
    await assert.rejects(api.createApi({ fetch: fetchFn }).get('/api/x'), (err) => {
      assert.equal(err.message, expected);
      assert.ok(!looksLikeJson(err.message) && !/</.test(err.message));
      return true;
    });
  }
});

test('AC-17 2xx с тяло, което не е JSON -> грешка с изречение, а не тих успех', async () => {
  await assert.rejects(api.createApi({ fetch: reply(200, 'ok', 'text/plain') }).get('/api/x'),
    { message: api.MESSAGES.server });
});

test('AC-17 сървърът не отговаря (мрежова грешка) -> „Сървърът не отговаря…“', async () => {
  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(api.createApi({ fetch: down }).get('/api/events'), { message: api.MESSAGES.network, status: 0 });
});

test('AC-17 изтекъл таймаут -> „Сървърът не отговори навреме…“; заявката наистина се прекъсва', async () => {
  // Като истински fetch: държи процеса жив, докато чака (AbortSignal.timeout е с unref-нат таймер;
  // виж test/model/geminiClient.test.js). Тук досега минаваше само защото в файла слуша сървър.
  let aborted = false;
  const hang = (p, init) => new Promise((resolve, reject) => {
    const socket = setTimeout(() => reject(new TypeError('fetch failed: никой не прекъсна заявката')), 5000);
    init.signal.addEventListener('abort', () => {
      clearTimeout(socket);
      aborted = true;
      reject(init.signal.reason);
    }, { once: true });
  });
  await assert.rejects(api.createApi({ fetch: hang, timeoutMs: 20 }).get('/api/events'),
    { message: api.MESSAGES.timeout, status: 0 });
  assert.ok(aborted);
});

test('AC-17 таймаут, докато се чете тялото -> пак изречението за таймаут', async () => {
  const slowBody = async () => ({
    status: 200, ok: true, headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => { throw new DOMException('timed out', 'TimeoutError'); },
  });
  await assert.rejects(api.createApi({ fetch: slowBody }).get('/api/x'), { message: api.MESSAGES.timeout });
});

test('api.js праща JSON заглавка и тяло само при запис; GET и DELETE са без тяло', async () => {
  const seen = [];
  const spy = async (p, init) => { seen.push([init.method, init.headers['content-type'], init.body]); return new Response(null, { status: 204 }); };
  const client = api.createApi({ fetch: spy });
  await client.get('/a');
  await client.del('/a');
  await client.post('/a');
  await client.patch('/a', { x: 1 });
  assert.deepEqual(seen, [
    ['GET', undefined, undefined],
    ['DELETE', undefined, undefined],
    ['POST', 'application/json', '{}'],
    ['PATCH', 'application/json', '{"x":1}'],
  ]);
});
