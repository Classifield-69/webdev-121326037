'use strict';
// Вход с Google на ниво сервиз: правилата за свързване от SPEC.md (Auth) и AC-5.
// Профилът идва наготово (sub, email, emailVerified, name): разговорът с Google е в
// src/auth/google.js и тук не участва, затова тестовете нямат мрежа.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const { createAuthService, SESSION_TTL_MS } = require('../../src/services/authService');
const identitiesData = require('../../src/data/identities');
const usersData = require('../../src/data/users');
const { ServiceError } = require('../../src/services/errors');

const MSG = {
  unverified: 'Google не потвърди този имейл, затова не може да се влезе с него. Влез с имейл и парола.',
  otherGoogle: 'Този имейл вече е свързан с друг Google акаунт.',
  badProfile: 'Google не върна валиден профил.',
};

let db;
let close;
let auth;
before(async () => {
  ({ db, close } = await newTestDb());
  auth = createAuthService(db);
});
after(() => close());

let n = 0;
const profile = (over = {}) => {
  n += 1;
  return { sub: `google-sub-${n}-${crypto.randomBytes(3).toString('hex')}`, email: `g${n}@example.com`, emailVerified: true, name: 'Мария Иванова', ...over };
};
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const usersWith = (email) => f.count(db, 'SELECT count(*) AS n FROM users WHERE email = $1', [email]);
const identitiesOf = (sub) => db.query("SELECT user_id FROM identities WHERE provider = 'google' AND subject = $1", [sub]).then((r) => r.rows);
const sessionsOf = (userId) => f.count(db, 'SELECT count(*) AS n FROM sessions WHERE user_id = $1', [userId]);
const totals = async () => ({
  users: await f.count(db, 'SELECT count(*) AS n FROM users'),
  identities: await f.count(db, 'SELECT count(*) AS n FROM identities'),
  sessions: await f.count(db, 'SELECT count(*) AS n FROM sessions'),
});
const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});

// ---- AC-5: нов потвърден имейл ---------------------------------------------------

test('AC-5 вход с Google с нов, потвърден имейл -> точно един ред в users, един в identities (google, sub) и сесия в sessions', async () => {
  const p = profile();
  const before = await totals();
  const startedAt = Date.now();
  const { user, token, expiresAt } = await auth.signInWithGoogle(p);

  const after = await totals();
  assert.deepEqual(after, { users: before.users + 1, identities: before.identities + 1, sessions: before.sessions + 1 });
  assert.deepEqual(Object.keys(user).sort(), ['display_name', 'email', 'id']);
  assert.equal(user.email, p.email);
  assert.equal(user.display_name, 'Мария Иванова');

  const { rows: [row] } = await db.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  assert.equal(row.password_hash, null, 'акаунт само от Google няма парола');
  assert.deepEqual(await identitiesOf(p.sub), [{ user_id: user.id }]);

  // Същата сесия като при локален вход: в sessions е SHA-256 на токена, 7 дни.
  const { rows: sessions } = await db.query('SELECT token_hash FROM sessions WHERE user_id = $1', [user.id]);
  assert.deepEqual(sessions, [{ token_hash: sha256(token) }]);
  assert.ok(Math.abs(expiresAt.getTime() - (startedAt + SESSION_TTL_MS)) < 5000);
  assert.deepEqual(await auth.findSessionByToken(token), user);
});

test('AC-5 имейлът от Google се нормализира (малки букви, без интервали)', async () => {
  const { user } = await auth.signInWithGoogle(profile({ email: '  New.Person@Example.COM ' }));
  assert.equal(user.email, 'new.person@example.com');
});

test('AC-5 без име от Google display_name е частта преди @; твърде дълго име се реже до 100 знака', async () => {
  for (const name of [undefined, '   ', 42]) {
    const p = profile({ name });
    const { user } = await auth.signInWithGoogle(p);
    assert.equal(user.display_name, p.email.split('@')[0]);
  }
  const { user } = await auth.signInWithGoogle(profile({ name: `  ${'я'.repeat(150)}  ` }));
  assert.equal(user.display_name, 'я'.repeat(100));
});

test('AC-5 повторен вход със същия sub -> същият потребител, нова сесия, без нови редове в users и identities', async () => {
  const p = profile();
  const first = await auth.signInWithGoogle(p);
  const before = await totals();
  // Google може да смени имейла или името на акаунта; ключът е sub.
  const second = await auth.signInWithGoogle({ ...p, email: 'changed@example.com', name: 'Друго име' });
  assert.deepEqual(second.user, first.user);
  assert.notEqual(second.token, first.token);
  const after = await totals();
  assert.deepEqual(after, { ...before, sessions: before.sessions + 1 });
});

// ---- свързване с локален акаунт --------------------------------------------------

test('AC-5 потвърден имейл на съществуващ локален акаунт -> identity се свързва към него, без нов ред в users', async () => {
  const { user: local } = await auth.register({ email: 'local-then-google@example.com', password: 'Pa55-word!', display_name: 'Локален' });
  const p = profile({ email: 'Local-Then-Google@example.com' });
  const before = await totals();
  const { user } = await auth.signInWithGoogle(p);

  assert.deepEqual(user, local, 'същият акаунт, името не се презаписва');
  assert.deepEqual(await identitiesOf(p.sub), [{ user_id: local.id }]);
  assert.equal(await usersWith('local-then-google@example.com'), 1);
  assert.deepEqual(await totals(), { users: before.users, identities: before.identities + 1, sessions: before.sessions + 1 });
  // Паролата продължава да работи: един човек, два входа, един акаунт.
  const { user: again } = await auth.login({ email: local.email, password: 'Pa55-word!' });
  assert.equal(again.id, local.id);
});

test('AC-5 непотвърден имейл, който е нов -> forbidden; не се създава акаунт, identity или сесия', async () => {
  const before = await totals();
  for (const emailVerified of [false, undefined, 'true']) {
    const p = profile({ emailVerified });
    await rejectsWith(auth.signInWithGoogle(p), 'forbidden', MSG.unverified);
    assert.equal(await usersWith(p.email), 0);
  }
  assert.deepEqual(await totals(), before);
});

test('AC-5 непотвърден имейл на съществуващ акаунт -> forbidden и identity НЕ се свързва', async () => {
  const owner = await f.createUser(db, { email: 'victim@example.com' });
  const before = await totals();
  await rejectsWith(auth.signInWithGoogle(profile({ email: 'victim@example.com', emailVerified: false })), 'forbidden', MSG.unverified);
  assert.deepEqual(await totals(), before);
  assert.equal(await sessionsOf(owner.id), 0);
});

test('вече свързан sub влиза и когато Google в момента не потвърждава имейла (ключът е sub, не имейлът)', async () => {
  const p = profile();
  const { user } = await auth.signInWithGoogle(p);
  const again = await auth.signInWithGoogle({ ...p, emailVerified: false });
  assert.equal(again.user.id, user.id);
});

test('имейл, свързан с друг Google акаунт (друг sub) -> conflict и нищо не се променя', async () => {
  const p = profile();
  const { user } = await auth.signInWithGoogle(p);
  const before = await totals();
  const other = profile({ email: p.email });
  await rejectsWith(auth.signInWithGoogle(other), 'conflict', MSG.otherGoogle);
  assert.deepEqual(await totals(), before);
  assert.deepEqual(await identitiesOf(other.sub), []);
  assert.equal(await sessionsOf(user.id), 1);
});

test('невалиден профил (липсващ sub, лош имейл, null) -> validation без запис', async () => {
  const before = await totals();
  for (const bad of [profile({ sub: '' }), profile({ sub: 123 }), profile({ email: 'не-е-имейл' }), profile({ email: undefined }), null, undefined]) {
    await rejectsWith(auth.signInWithGoogle(bad), 'validation', MSG.badProfile);
  }
  assert.deepEqual(await totals(), before);
});

test('sub по-дълъг от 255 знака -> validation без запис; точно 255 се приема', async () => {
  const before = await totals();
  await rejectsWith(auth.signInWithGoogle(profile({ sub: 'x'.repeat(256) })), 'validation', MSG.badProfile);
  assert.deepEqual(await totals(), before);
  const { user } = await auth.signInWithGoogle(profile({ sub: 'y'.repeat(255) }));
  assert.ok(user.id);
});

// ---- надпревари (два callback-а едновременно) -------------------------------------

test('надпревара: друг callback със същия sub е записал identity между проверката и INSERT (23505) -> влиза като него', async (t) => {
  const p = profile();
  const { user: winner } = await auth.signInWithGoogle(p);
  // Първото търсене „не вижда“ identity, а проверката в транзакцията — също;
  // UNIQUE (provider, subject) я пази и сервизът търси отново.
  const real = identitiesData.findUserBySubject;
  let calls = 0;
  t.mock.method(identitiesData, 'findUserBySubject', (...args) => (++calls === 1 ? null : real(...args)));
  t.mock.method(identitiesData, 'existsForUser', async () => false);
  const before = await totals();
  const { user } = await auth.signInWithGoogle(p);
  assert.equal(user.id, winner.id);
  assert.deepEqual(await totals(), { ...before, sessions: before.sessions + 1 });
});

test('надпревара: имейлът е зает между проверката и INSERT в users (23505), а sub няма identity -> conflict', async (t) => {
  await f.createUser(db, { email: 'race@example.com' });
  t.mock.method(usersData, 'findByEmail', async () => null);
  const before = await totals();
  await rejectsWith(auth.signInWithGoogle(profile({ email: 'race@example.com' })), 'conflict', MSG.otherGoogle);
  assert.deepEqual(await totals(), before);
});

test('друга грешка от базата при вход с Google не се маскира като conflict', async (t) => {
  const boom = Object.assign(new Error('връзката падна'), { code: '57P01' });
  t.mock.method(identitiesData, 'insert', async () => { throw boom; });
  const before = await totals();
  await assert.rejects(auth.signInWithGoogle(profile()), (err) => err === boom);
  assert.deepEqual(await totals(), before, 'транзакцията е върната: няма потребител без identity');
});
