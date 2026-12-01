'use strict';
// Клиентът към Google с фалшив fetch: без мрежа и без истински ключове.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createGoogleClient, GOOGLE_CALLBACK_PATH } = require('../../src/auth/google');

const CLIENT_ID = 'test-client.apps.example';
const SECRET = 'test-secret-value-xyz';
const REDIRECT = `https://app.example${GOOGLE_CALLBACK_PATH}`;
const NOW = Date.parse('2026-12-01T10:00:00Z');

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const idToken = (claims) => `${b64url({ alg: 'RS256' })}.${b64url(claims)}.signature`;
const claims = (over = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234567890', email: 'm@example.com',
  email_verified: true, name: 'Мария', exp: Math.floor(NOW / 1000) + 3600, ...over,
});

// Фалшив fetch: записва заявката и връща подадения отговор.
function fakeFetch(respond) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { fn, calls };
}
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

function client(fetchImpl) {
  return createGoogleClient({ clientId: CLIENT_ID, clientSecret: SECRET, redirectUri: REDIRECT, fetch: fetchImpl, now: () => NOW });
}

test('callback адресът е /api/auth/google/callback (същият трябва да е в Google Cloud Console)', () => {
  assert.equal(GOOGLE_CALLBACK_PATH, '/api/auth/google/callback');
});

test('newAuthRequest: адрес към Google с client_id, redirect_uri, scope, state и PKCE S256', () => {
  const { url, state, verifier } = client(async () => { throw new Error('без мрежа'); }).newAuthRequest();
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  const p = u.searchParams;
  assert.equal(p.get('client_id'), CLIENT_ID);
  assert.equal(p.get('redirect_uri'), REDIRECT);
  assert.equal(p.get('response_type'), 'code');
  assert.deepEqual(p.get('scope').split(' ').sort(), ['email', 'openid', 'profile']);
  assert.equal(p.get('state'), state);
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('code_challenge'), crypto.createHash('sha256').update(verifier).digest('base64url'));
  assert.ok(!url.includes(SECRET), 'тайната никога не отива към браузъра');
  // 32 случайни байта в base64url = 43 знака; verifier по RFC 7636 е 43–128 знака.
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
});

test('newAuthRequest: всяко извикване дава нов state и нов verifier', () => {
  const c = client(async () => {});
  const a = c.newAuthRequest();
  const b = c.newAuthRequest();
  assert.notEqual(a.state, b.state);
  assert.notEqual(a.verifier, b.verifier);
});

test('exchangeCode: POST към token endpoint с code, verifier, тайната и redirect_uri; таймаут; връща профила', async () => {
  const fake = fakeFetch(() => json(200, { id_token: idToken(claims()) }));
  const profile = await client(fake.fn).exchangeCode({ code: 'auth-code-1', codeVerifier: 'v'.repeat(43) });

  assert.deepEqual(profile, { sub: '1234567890', email: 'm@example.com', emailVerified: true, name: 'Мария' });
  assert.equal(fake.calls.length, 1);
  const { url, init } = fake.calls[0];
  assert.equal(url, 'https://oauth2.googleapis.com/token');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['content-type'], 'application/x-www-form-urlencoded');
  const body = new URLSearchParams(init.body);
  assert.deepEqual(Object.fromEntries(body), {
    code: 'auth-code-1', code_verifier: 'v'.repeat(43), client_id: CLIENT_ID, client_secret: SECRET,
    redirect_uri: REDIRECT, grant_type: 'authorization_code',
  });
  assert.ok(init.signal instanceof AbortSignal, 'Google, който не отговаря, не държи заявката вечно');
});

test('exchangeCode: iss без https (accounts.google.com) също е от Google', async () => {
  const fake = fakeFetch(() => json(200, { id_token: idToken(claims({ iss: 'accounts.google.com' })) }));
  assert.equal((await client(fake.fn).exchangeCode({ code: 'c', codeVerifier: 'v' })).sub, '1234567890');
});

test('exchangeCode: email_verified, който не е точно true, е непотвърден; липсващо име е undefined', async () => {
  for (const email_verified of [false, 'true', undefined]) {
    const fake = fakeFetch(() => json(200, { id_token: idToken(claims({ email_verified, name: undefined })) }));
    const p = await client(fake.fn).exchangeCode({ code: 'c', codeVerifier: 'v' });
    assert.equal(p.emailVerified, false, String(email_verified));
    assert.equal(p.name, undefined);
  }
});

test('exchangeCode отказва отговор, на който не може да се вярва; тайната не е в съобщението', async () => {
  const cases = {
    'статус 400 от Google': () => json(400, { error: 'invalid_grant' }),
    'без id_token': () => json(200, { access_token: 'x' }),
    'id_token не е JWT': () => json(200, { id_token: 'не-е-jwt' }),
    'payload не е JSON': () => json(200, { id_token: 'a.@@@.c' }),
    'чужд aud': () => json(200, { id_token: idToken(claims({ aud: 'other-client' })) }),
    'чужд iss': () => json(200, { id_token: idToken(claims({ iss: 'https://evil.example' })) }),
    'изтекъл': () => json(200, { id_token: idToken(claims({ exp: Math.floor(NOW / 1000) - 1 })) }),
    'без exp': () => json(200, { id_token: idToken(claims({ exp: undefined })) }),
    'без sub': () => json(200, { id_token: idToken(claims({ sub: undefined })) }),
  };
  for (const [name, respond] of Object.entries(cases)) {
    await assert.rejects(
      client(fakeFetch(respond).fn).exchangeCode({ code: 'c', codeVerifier: 'v' }),
      (err) => err instanceof Error && /^Google:/.test(err.message) && !err.message.includes(SECRET),
      name,
    );
  }
});

test('exchangeCode: мрежова грешка или таймаут стига до извикващия', async () => {
  const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  await assert.rejects(client(async () => { throw timeout; }).exchangeCode({ code: 'c', codeVerifier: 'v' }), (err) => err === timeout);
});

test('по подразбиране ползва глобалния fetch и текущото време', async (t) => {
  const c = createGoogleClient({ clientId: CLIENT_ID, clientSecret: SECRET, redirectUri: REDIRECT });
  const exp = Math.floor(Date.now() / 1000) + 600;
  const mocked = t.mock.method(globalThis, 'fetch', async () => json(200, { id_token: idToken(claims({ exp })) }));
  assert.equal((await c.exchangeCode({ code: 'c', codeVerifier: 'v' })).email, 'm@example.com');
  assert.equal(mocked.mock.callCount(), 1);
});
