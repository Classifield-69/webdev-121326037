'use strict';
// GET /api/auth/google и /api/auth/google/callback с фалшив Google клиент (без мрежа).
// Фалшивият клиент има същата форма като src/auth/google.js: newAuthRequest() и exchangeCode().
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const { newTestDb } = require('../helpers/testDb');
const { createApp } = require('../../src/app');

const devConfig = Object.freeze({ databaseUrl: 'postgres://unused/db', port: 3000, isProduction: false, publicBaseUrl: null, google: null });
const prodConfig = Object.freeze({ ...devConfig, isProduction: true });
const AUTH_URL = 'https://accounts.example/auth';

let db;
let close;
const servers = [];
before(async () => { ({ db, close } = await newTestDb()); });
after(async () => {
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  await close();
});

async function listen({ config = devConfig, google } = {}) {
  const server = createApp({ config, db, google }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

// Всеки фалшив клиент дава нов state/verifier и записва какво е поискано от него.
let n = 0;
function fakeGoogle(exchange) {
  const calls = [];
  return {
    calls,
    newAuthRequest() {
      n += 1;
      const state = `state${n}`.padEnd(43, 'S');
      const verifier = `verifier${n}`.padEnd(43, 'V');
      return { state, verifier, url: `${AUTH_URL}?state=${state}` };
    },
    async exchangeCode(args) {
      calls.push(args);
      return exchange(args);
    },
  };
}
const profile = (over = {}) => ({ sub: `sub-${crypto.randomBytes(4).toString('hex')}`, email: `r${++n}@example.com`, emailVerified: true, name: 'Петър', ...over });

const get = (url, cookie) => fetch(url, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const setCookie = (res, name) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
const cookieValue = (res, name) => new RegExp(`^${name}=([^;]*)`).exec(setCookie(res, name) ?? '')?.[1];
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const count = async (sql, params) => Number((await db.query(sql, params)).rows[0].n);

// Стъпка 1 от потока: /api/auth/google -> бисквитката g_oauth и state.
async function start(base) {
  const res = await get(`${base}/api/auth/google`);
  const state = new URL(res.headers.get('location')).searchParams.get('state');
  return { res, state, cookie: `g_oauth=${cookieValue(res, 'g_oauth')}` };
}

// ---- AC-5 целият поток ---------------------------------------------------------

test('AC-5 вход през Google с нов, потвърден имейл -> 302 към /events.html, бисквитка sid и по един ред в users, identities и sessions', async () => {
  const p = profile();
  const google = fakeGoogle(() => p);
  const base = await listen({ google });
  const users = await count('SELECT count(*) AS n FROM users');

  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=code-1`, cookie);

  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/events.html');
  assert.equal(google.calls.length, 1);
  assert.equal(google.calls[0].code, 'code-1');
  assert.match(google.calls[0].codeVerifier, /^verifier/);

  const sid = cookieValue(res, 'sid');
  assert.ok(sid, 'сесийна бисквитка, както при локален вход');
  assert.match(setCookie(res, 'sid'), /HttpOnly/i);
  assert.match(setCookie(res, 'sid'), /SameSite=Lax/i);

  assert.equal(await count('SELECT count(*) AS n FROM users'), users + 1);
  const { rows: [user] } = await db.query('SELECT id, password_hash FROM users WHERE email = $1', [p.email]);
  assert.equal(user.password_hash, null);
  assert.equal(await count("SELECT count(*) AS n FROM identities WHERE provider = 'google' AND subject = $1 AND user_id = $2", [p.sub, user.id]), 1);
  assert.equal(await count('SELECT count(*) AS n FROM sessions WHERE user_id = $1 AND token_hash = $2', [user.id, sha256(sid)]), 1);

  const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: `sid=${sid}` } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, p.email);
});

test('AC-5 бисквитката g_oauth се изтрива след callback, а повторен callback със същия state е отказан', async () => {
  const base = await listen({ google: fakeGoogle(() => profile()) });
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=c`, cookie);
  assert.match(setCookie(res, 'g_oauth'), /Expires=Thu, 01 Jan 1970/);
  // Браузърът вече няма g_oauth; без нея state не може да се провери.
  const again = await get(`${base}/api/auth/google/callback?state=${state}&code=c`);
  assert.equal(again.headers.get('location'), '/login.html?auth_error=state');
});

// ---- началото на потока --------------------------------------------------------

test('GET /api/auth/google -> 302 към Google и g_oauth (HttpOnly, SameSite=Lax, само за /api/auth/google, 10 мин)', async () => {
  const base = await listen({ google: fakeGoogle(() => profile()) });
  const { res, state } = await start(base);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get('location').startsWith(AUTH_URL));
  const c = setCookie(res, 'g_oauth');
  assert.match(c, /HttpOnly/i);
  assert.match(c, /SameSite=Lax/i);
  assert.match(c, /Path=\/api\/auth\/google(;|$)/);
  assert.match(c, /Max-Age=600/);
  assert.doesNotMatch(c, /Secure/i);
  assert.ok(cookieValue(res, 'g_oauth').startsWith(`${state}.`));
});

test('в продукция g_oauth е Secure', async () => {
  const base = await listen({ config: prodConfig, google: fakeGoogle(() => profile()) });
  const { res } = await start(base);
  assert.match(setCookie(res, 'g_oauth'), /Secure/i);
});

// Бутонът „Вход с Google“ е обикновен линк: 503 JSON би показал суров JSON в браузъра (docs/UI.md),
// затова без настроен Google браузърът се връща на входа с код, а login.html го казва с изречение.
test('без настроен Google -> 302 към /login.html?auth_error=unconfigured и за началото, и за callback', async () => {
  const base = await listen();
  for (const path of ['/api/auth/google', '/api/auth/google/callback?state=x&code=y']) {
    const res = await get(`${base}${path}`);
    assert.equal(res.status, 302, path);
    assert.equal(res.headers.get('location'), '/login.html?auth_error=unconfigured', path);
    assert.equal(setCookie(res, 'g_oauth'), undefined, path);
  }
});

// ---- отказите в callback: пренасочване към /login.html с код, без нов акаунт ----------------

test('callback с грешен или липсващ state -> /login.html?auth_error=state; Google не се пита и няма нов акаунт', async () => {
  const google = fakeGoogle(() => profile());
  const base = await listen({ google });
  const users = await count('SELECT count(*) AS n FROM users');
  const { state, cookie } = await start(base);
  for (const [query, c] of [
    [`state=wrong&code=c`, cookie],
    [`code=c`, cookie],
    [`state=${state}&state=${state}&code=c`, cookie],
    [`state=${state}&code=c`, undefined],
    [`state=${state}&code=c`, 'g_oauth=no-dot-here'],
    [`state=${state}&code=c`, `g_oauth=${state}.`],
  ]) {
    const res = await get(`${base}/api/auth/google/callback?${query}`, c);
    assert.equal(res.status, 302, query);
    assert.equal(res.headers.get('location'), '/login.html?auth_error=state', `${query} ${c}`);
  }
  assert.equal(google.calls.length, 0);
  assert.equal(await count('SELECT count(*) AS n FROM users'), users);
});

test('callback, в който потребителят е отказал в Google (?error=access_denied) -> /login.html?auth_error=denied', async () => {
  const google = fakeGoogle(() => profile());
  const base = await listen({ google });
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&error=access_denied`, cookie);
  assert.equal(res.headers.get('location'), '/login.html?auth_error=denied');
  assert.equal(google.calls.length, 0);
});

test('callback без code -> /login.html?auth_error=failed', async () => {
  const base = await listen({ google: fakeGoogle(() => profile()) });
  const { state, cookie } = await start(base);
  for (const q of [`state=${state}`, `state=${state}&code=`, `state=${state}&code=a&code=b`]) {
    const res = await get(`${base}/api/auth/google/callback?${q}`, cookie);
    assert.equal(res.headers.get('location'), '/login.html?auth_error=failed', q);
  }
});

test('грешка при размяната на кода (Google не отговаря, лош токен) -> /login.html?auth_error=google; в лога само съобщението', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const base = await listen({ google: fakeGoogle(() => { throw new Error('Google: чужд aud.'); }) });
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=c`, cookie);
  assert.equal(res.headers.get('location'), '/login.html?auth_error=google');
  assert.equal(setCookie(res, 'sid'), undefined);
  assert.equal(logged.mock.callCount(), 1);
  assert.match(String(logged.mock.calls[0].arguments[0]), /чужд aud/);
});

test('AC-5 непотвърден имейл -> /login.html?auth_error=unverified, без акаунт и без сесия', async () => {
  const p = profile({ emailVerified: false });
  const base = await listen({ google: fakeGoogle(() => p) });
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=c`, cookie);
  assert.equal(res.headers.get('location'), '/login.html?auth_error=unverified');
  assert.equal(setCookie(res, 'sid'), undefined);
  assert.equal(await count('SELECT count(*) AS n FROM users WHERE email = $1', [p.email]), 0);
});

test('имейл, свързан с друг Google акаунт -> /login.html?auth_error=conflict', async () => {
  const first = profile();
  const google = fakeGoogle(() => first);
  const base = await listen({ google });
  let s = await start(base);
  await get(`${base}/api/auth/google/callback?state=${s.state}&code=c`, s.cookie);

  const other = profile({ email: first.email });
  const base2 = await listen({ google: fakeGoogle(() => other) });
  s = await start(base2);
  const res = await get(`${base2}/api/auth/google/callback?state=${s.state}&code=c`, s.cookie);
  assert.equal(res.headers.get('location'), '/login.html?auth_error=conflict');
});

test('невалиден профил от Google -> /login.html?auth_error=failed', async () => {
  const base = await listen({ google: fakeGoogle(() => profile({ sub: '' })) });
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=c`, cookie);
  assert.equal(res.headers.get('location'), '/login.html?auth_error=failed');
});

test('неочаквана грешка от базата при вход с Google -> 500 JSON без детайли (не се крие зад auth_error)', async (t) => {
  t.mock.method(console, 'error', () => {});
  const broken = { ...db, query: async () => { throw new Error('базата падна: secret-host'); }, tx: async () => { throw new Error('базата падна'); } };
  const server = createApp({ config: devConfig, db: broken, google: fakeGoogle(() => profile()) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const { state, cookie } = await start(base);
  const res = await get(`${base}/api/auth/google/callback?state=${state}&code=c`, cookie);
  assert.equal(res.status, 500);
  assert.ok(!(await res.text()).includes('secret-host'));
});
