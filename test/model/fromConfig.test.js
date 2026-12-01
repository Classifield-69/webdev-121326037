'use strict';
// Сглобяването на истинския клиент за модела от config в createApp (app.js → modelFromConfig).
// Тестът е тук, а не в test/routes/: той назовава адреса на доставчика, а HTTP тестовете не трябва.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');

const TEXT = 'Шахматен турнир за начинаещи в петък вечер';

// Истинският клиент от config (GEMINI_API_KEY зададен), но глобалният fetch е капан:
// заявките към 127.0.0.1 минават, всяка друга се записва и получава 503 — до Google не се стига.
test('AC-19 с ключ в config и спрял доставчик -> резервна чернова; ключът е само в заглавката', async (t) => {
  t.mock.method(console, 'error', () => {});
  const realFetch = globalThis.fetch;
  const outside = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('http://127.0.0.1:')) return realFetch(url, init);
    outside.push({ url: String(url), key: init.headers['x-goog-api-key'] });
    return new Response('{}', { status: 503 });
  });
  const real = await startApp({ config: { model: { apiKey: 'trap-key', modelName: 'gemini-3.5-flash-lite' } } });
  t.after(() => real.stop());
  const user = await f.createUser(real.db);
  const club = await f.createClub(real.db);
  await f.addMember(real.db, user.id, club.id, 'organizer');
  const res = await real.call('POST', '/api/events/draft', { token: await f.createSession(real.db, user.id),
    body: { text: TEXT } });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).source, 'fallback');
  assert.equal(outside.length, 1);
  assert.match(outside[0].url, /^https:\/\/generativelanguage\.googleapis\.com\/.*gemini-3\.5-flash-lite/);
  assert.doesNotMatch(outside[0].url, /trap-key/);
  assert.equal(outside[0].key, 'trap-key');
});
