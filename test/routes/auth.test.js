'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const { newTestDb } = require('../helpers/testDb');
const { createApp } = require('../../src/app');

const devConfig = Object.freeze({ databaseUrl: 'postgres://unused/db', port: 3000, isProduction: false });
const prodConfig = Object.freeze({ ...devConfig, isProduction: true });

let db;
let close;
const servers = [];
let base;
let prodBase;

async function listen(config) {
  const server = createApp({ config, db }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  ({ db, close } = await newTestDb());
  base = await listen(devConfig);
  prodBase = await listen(prodConfig);
});
after(async () => {
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  await close();
});

let n = 0;
const fresh = (over = {}) => ({ email: `http${++n}@example.com`, password: 'Pa55-word!', display_name: 'Иван', ...over });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const post = (url, body, headers = {}) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const sidCookie = (res) => res.headers.getSetCookie().find((c) => c.startsWith('sid='));
const sidValue = (res) => /^sid=([^;]*)/.exec(sidCookie(res) ?? '')?.[1];
const sessionRows = async (token) =>
  Number((await db.query('SELECT count(*) AS n FROM sessions WHERE token_hash = $1', [sha256(token)])).rows[0].n);

test('AC-1 POST /api/auth/register -> 201 и { user } без хеш на паролата; сесия в бисквитка sid', async () => {
  const input = fresh();
  const res = await post(`${base}/api/auth/register`, input);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['user']);
  assert.deepEqual(Object.keys(body.user).sort(), ['display_name', 'email', 'id']);
  assert.equal(body.user.email, input.email);
  const token = sidValue(res);
  assert.ok(token, 'няма бисквитка sid');
  assert.equal(await sessionRows(token), 1);
});

test('бисквитката sid е HttpOnly, SameSite=Lax, Path=/ и има срок; без Secure извън продукция', async () => {
  const res = await post(`${base}/api/auth/register`, fresh());
  const cookie = sidCookie(res);
  assert.match(cookie, /;\s*HttpOnly(;|$)/i);
  assert.match(cookie, /;\s*SameSite=Lax(;|$)/i);
  assert.match(cookie, /;\s*Path=\/(;|$)/);
  assert.match(cookie, /;\s*Expires=/i);
  assert.doesNotMatch(cookie, /;\s*Secure(;|$)/i);
});

test('в продукция бисквитката sid е и Secure (при вход и при изход)', async () => {
  const input = fresh();
  const reg = await post(`${prodBase}/api/auth/register`, input);
  assert.match(sidCookie(reg), /;\s*Secure(;|$)/i);
  const login = await post(`${prodBase}/api/auth/login`, { email: input.email, password: input.password });
  assert.match(sidCookie(login), /;\s*Secure(;|$)/i);
  const out = await post(`${prodBase}/api/auth/logout`, undefined, { cookie: `sid=${sidValue(login)}` });
  assert.match(sidCookie(out), /;\s*Secure(;|$)/i);
});

test('AC-3 POST /api/auth/register със зает имейл -> 409 с изречението от SPEC; users не се променя', async () => {
  const input = fresh();
  await post(`${base}/api/auth/register`, input);
  const users = async () => Number((await db.query('SELECT count(*) AS n FROM users')).rows[0].n);
  const before = await users();
  const res = await post(`${base}/api/auth/register`, { ...input, password: 'друга-парола-1' });
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'Този имейл вече има акаунт. Влез с парола или с Google.' });
  assert.equal(sidCookie(res), undefined);
  assert.equal(await users(), before);
});

test('регистрация с невалидни данни -> 400 с изречение; без тяло също 400', async () => {
  const res = await post(`${base}/api/auth/register`, fresh({ password: 'kratka' }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'Паролата трябва да е поне 10 знака.' });
  const empty = await post(`${base}/api/auth/register`, undefined);
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error, 'Въведи валиден имейл адрес.');
});

test('POST под /api без Content-Type: application/json -> 415 и нищо не се записва (защита от CSRF с форма)', async () => {
  const input = fresh();
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(input).toString(),
  });
  assert.equal(res.status, 415);
  assert.deepEqual(await res.json(), { error: 'Заявката трябва да е JSON (Content-Type: application/json).' });
  const { rows } = await db.query('SELECT 1 FROM users WHERE email = $1', [input.email]);
  assert.equal(rows.length, 0);
  // GET не носи тяло и не се засяга.
  assert.equal((await fetch(`${base}/api/auth/me`)).status, 401);
});

test('POST /api/auth/login: вярна парола -> 200 и нова сесия; грешна -> 401 без бисквитка', async () => {
  const input = fresh();
  const reg = await (await post(`${base}/api/auth/register`, input)).json();
  const ok = await post(`${base}/api/auth/login`, { email: input.email, password: input.password });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { user: reg.user });
  assert.equal(await sessionRows(sidValue(ok)), 1);

  const bad = await post(`${base}/api/auth/login`, { email: input.email, password: 'gre6na-parola' });
  assert.equal(bad.status, 401);
  assert.deepEqual(await bad.json(), { error: 'Грешен имейл или парола.' });
  assert.equal(sidCookie(bad), undefined);
});

test('GET /api/auth/me: с валидна бисквитка -> 200 { user }; без или с невалидна -> 401 „Влез в профила си.“', async () => {
  const res = await post(`${base}/api/auth/register`, fresh());
  const { user } = await res.json();
  const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: `theme=dark; sid=${sidValue(res)}` } });
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), { user });

  for (const headers of [{}, { cookie: 'sid=nevaliden' }]) {
    const anon = await fetch(`${base}/api/auth/me`, { headers });
    assert.equal(anon.status, 401);
    assert.deepEqual(await anon.json(), { error: 'Влез в профила си.' });
  }
});

test('AC-4 POST /api/auth/logout -> 204, трие реда в sessions и изчиства бисквитката; старата бисквитка не важи', async () => {
  const reg = await post(`${base}/api/auth/register`, fresh());
  const token = sidValue(reg);
  assert.equal(await sessionRows(token), 1);

  const res = await post(`${base}/api/auth/logout`, undefined, { cookie: `sid=${token}` });
  assert.equal(res.status, 204);
  assert.equal(await sessionRows(token), 0, 'редът в sessions трябва да е изтрит, не само бисквитката');

  const cleared = sidCookie(res);
  assert.match(cleared, /^sid=;/);
  assert.match(cleared, /Expires=Thu, 01 Jan 1970/i);
  assert.match(cleared, /;\s*Path=\/(;|$)/);
  assert.match(cleared, /;\s*HttpOnly(;|$)/i);
  assert.match(cleared, /;\s*SameSite=Lax(;|$)/i);

  const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: `sid=${token}` } });
  assert.equal(me.status, 401);
});

test('изход без сесия или с изтрита сесия -> 204', async () => {
  assert.equal((await post(`${base}/api/auth/logout`, undefined)).status, 204);
  assert.equal((await post(`${base}/api/auth/logout`, undefined, { cookie: 'sid=nyama-takava' })).status, 204);
});
