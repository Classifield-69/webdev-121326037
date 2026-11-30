'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { newTestDb } = require('../helpers/testDb');
const { createAuthService, SESSION_TTL_MS } = require('../../src/services/authService');
const passwords = require('../../src/services/passwords');
const { ServiceError } = require('../../src/services/errors');

const TAKEN = 'Този имейл вече има акаунт. Влез с парола или с Google.';
const BAD_LOGIN = 'Грешен имейл или парола.';

let db;
let close;
let auth;
before(async () => {
  ({ db, close } = await newTestDb());
  auth = createAuthService(db);
});
after(() => close());

let n = 0;
const fresh = (over = {}) => ({ email: `user${++n}@example.com`, password: 'Pa55-word!', display_name: 'Иван', ...over });
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const count = async (sql, params) => Number((await db.query(sql, params)).rows[0].n);
const usersCount = () => count('SELECT count(*) AS n FROM users');
const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});

// ---- регистрация -----------------------------------------------------------------

test('AC-1 регистрация с парола от 10 знака -> scrypt хеш в users.password_hash, паролата не е в нито една таблица', async () => {
  const input = fresh({ password: 'Ab3$efgh-J' });
  assert.equal(input.password.length, 10);
  const { user } = await auth.register(input);
  assert.deepEqual(Object.keys(user).sort(), ['display_name', 'email', 'id']);
  assert.equal(user.email, input.email);

  const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  assert.match(rows[0].password_hash, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await passwords.verifyPassword(input.password, rows[0].password_hash), true);

  const tables = (await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
  )).rows;
  assert.ok(tables.length >= 5);
  for (const { table_name: table } of tables) {
    const dump = (await db.query(`SELECT t::text AS r FROM "${table}" t`)).rows.map((r) => r.r).join('\n');
    assert.ok(!dump.includes(input.password), `паролата е в ${table}`);
  }
});

test('AC-1 парола от 9 знака -> validation и няма нов ред в users', async () => {
  const before = await usersCount();
  await rejectsWith(auth.register(fresh({ password: '123456789' })), 'validation', 'Паролата трябва да е поне 10 знака.');
  await rejectsWith(auth.register(fresh({ password: undefined })), 'validation', 'Паролата трябва да е поне 10 знака.');
  assert.equal(await usersCount(), before);
});

test('парола от 200 знака се приема, от 201 -> validation', async () => {
  await auth.register(fresh({ password: 'п'.repeat(200) }));
  await rejectsWith(auth.register(fresh({ password: 'п'.repeat(201) })), 'validation', 'Паролата може да е най-много 200 знака.');
});

test('невалиден имейл -> validation', async () => {
  const bad = [undefined, '', '   ', 'bez-maimunka', 'a@', '@b.bg', 'a b@c.bg', `${'x'.repeat(250)}@e.bg`, 42];
  for (const email of bad) {
    await rejectsWith(auth.register(fresh({ email })), 'validation', 'Въведи валиден имейл адрес.');
  }
  await rejectsWith(auth.register(undefined), 'validation', 'Въведи валиден имейл адрес.');
});

test('имейлът се пази с малки букви и без интервали', async () => {
  const { user } = await auth.register(fresh({ email: '  Ana.Petrova@Example.COM ' }));
  assert.equal(user.email, 'ana.petrova@example.com');
});

test('display_name: липсващо, празно или над 100 знака -> validation; интервалите се махат', async () => {
  for (const display_name of [undefined, '', '   ', 'я'.repeat(101), 7]) {
    await rejectsWith(auth.register(fresh({ display_name })), 'validation', 'Името трябва да е от 1 до 100 знака.');
  }
  const { user } = await auth.register(fresh({ display_name: '  Мария  ' }));
  assert.equal(user.display_name, 'Мария');
});

test('AC-3 регистрация със съществуващ локален имейл (и в друг регистър) -> conflict; users не се променя', async () => {
  const input = fresh();
  await auth.register(input);
  const before = await usersCount();
  await rejectsWith(auth.register({ ...input, password: 'друга-парола-1' }), 'conflict', TAKEN);
  await rejectsWith(auth.register({ ...input, email: input.email.toUpperCase() }), 'conflict', TAKEN);
  assert.equal(await usersCount(), before);
});

test('AC-3 имейл на акаунт само от Google (без парола) -> същият conflict', async () => {
  const email = `google${++n}@example.com`;
  await db.query("INSERT INTO users (email, display_name) VALUES ($1, 'От Google')", [email]);
  const before = await usersCount();
  await rejectsWith(auth.register(fresh({ email })), 'conflict', TAKEN);
  assert.equal(await usersCount(), before);
});

// Две едновременни регистрации: и двете минават проверката, втората удря UNIQUE (23505).
function fakeDbFailingInsert(code) {
  const q = {
    query: async (text) => {
      if (/INSERT INTO users/.test(text)) throw Object.assign(new Error('insert failed'), { code });
      return { rows: [] };
    },
  };
  return { ...q, tx: (fn) => fn(q) };
}

test('AC-3 надпревара: нарушено UNIQUE (23505) при запис става същият conflict', async () => {
  await rejectsWith(createAuthService(fakeDbFailingInsert('23505')).register(fresh()), 'conflict', TAKEN);
});

test('друга грешка от базата при регистрация не се маскира като conflict', async () => {
  await assert.rejects(createAuthService(fakeDbFailingInsert('57P01')).register(fresh()), { message: 'insert failed', code: '57P01' });
});

test('регистрацията вписва: в sessions е SHA-256 на токена, не токенът; сесията изтича след 7 дни', async () => {
  const startedAt = Date.now();
  const { user, token, expiresAt } = await auth.register(fresh());
  assert.equal(SESSION_TTL_MS, 7 * 24 * 60 * 60 * 1000);
  assert.ok(typeof token === 'string' && token.length >= 43, 'поне 32 случайни байта');
  assert.ok(Math.abs(expiresAt.getTime() - (startedAt + SESSION_TTL_MS)) < 5000);

  const { rows } = await db.query('SELECT token_hash, expires_at FROM sessions WHERE user_id = $1', [user.id]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].token_hash, sha256(token));
  assert.equal(new Date(rows[0].expires_at).getTime(), expiresAt.getTime());
  const dump = (await db.query('SELECT t::text AS r FROM sessions t')).rows.map((r) => r.r).join('\n');
  assert.ok(!dump.includes(token));
});

// ---- вход ------------------------------------------------------------------------

test('вход с вярна парола -> нова сесия за същия потребител; имейлът не зависи от регистъра', async () => {
  const input = fresh();
  const { user } = await auth.register(input);
  const res = await auth.login({ email: ` ${input.email.toUpperCase()} `, password: input.password });
  assert.deepEqual(res.user, user);
  assert.equal(await count('SELECT count(*) AS n FROM sessions WHERE user_id = $1', [user.id]), 2);
  assert.deepEqual(await auth.findSessionByToken(res.token), user);
});

test('вход: грешна парола, непознат имейл и акаунт само от Google -> unauthorized с едно изречение', async () => {
  const input = fresh();
  await auth.register(input);
  const googleOnly = `google${++n}@example.com`;
  await db.query("INSERT INTO users (email, display_name) VALUES ($1, 'От Google')", [googleOnly]);

  await rejectsWith(auth.login({ email: input.email, password: 'грешна-парола' }), 'unauthorized', BAD_LOGIN);
  await rejectsWith(auth.login({ email: 'nyama@example.com', password: input.password }), 'unauthorized', BAD_LOGIN);
  await rejectsWith(auth.login({ email: googleOnly, password: input.password }), 'unauthorized', BAD_LOGIN);
});

test('вход с непознат имейл или акаунт без парола също пуска scrypt, за да не издава времето кой имейл съществува', async (t) => {
  const googleOnly = `google${++n}@example.com`;
  await db.query("INSERT INTO users (email, display_name) VALUES ($1, 'От Google')", [googleOnly]);
  const spy = t.mock.method(passwords, 'verifyPassword');
  await rejectsWith(auth.login({ email: 'nyama@example.com', password: 'Pa55-word!' }), 'unauthorized', BAD_LOGIN);
  await rejectsWith(auth.login({ email: 'nyama2@example.com', password: 'Pa55-word!' }), 'unauthorized', BAD_LOGIN);
  await rejectsWith(auth.login({ email: googleOnly, password: 'Pa55-word!' }), 'unauthorized', BAD_LOGIN);
  assert.equal(spy.mock.callCount(), 3);
  for (const call of spy.mock.calls) assert.match(call.arguments[1], /^scrypt\$/);
});

test('вход с непознат имейл или без парола отказва дори ако фалшивият хеш „съвпадне“', async (t) => {
  const googleOnly = `google${++n}@example.com`;
  await db.query("INSERT INTO users (email, display_name) VALUES ($1, 'От Google')", [googleOnly]);
  t.mock.method(passwords, 'verifyPassword', async () => true);
  await rejectsWith(auth.login({ email: 'nyama3@example.com', password: 'Pa55-word!' }), 'unauthorized', BAD_LOGIN);
  await rejectsWith(auth.login({ email: googleOnly, password: 'Pa55-word!' }), 'unauthorized', BAD_LOGIN);
});

test('вход с парола над 200 знака -> unauthorized без scrypt', async (t) => {
  const input = fresh();
  await auth.register(input);
  const spy = t.mock.method(passwords, 'verifyPassword');
  await rejectsWith(auth.login({ email: input.email, password: 'п'.repeat(201) }), 'unauthorized', BAD_LOGIN);
  assert.equal(spy.mock.callCount(), 0);
});

test('вход без имейл или парола -> validation „Въведи имейл и парола.“', async () => {
  for (const input of [undefined, {}, { email: 'a@b.bg' }, { password: 'Pa55-word!' }, { email: 1, password: 'Pa55-word!' }]) {
    await rejectsWith(auth.login(input), 'validation', 'Въведи имейл и парола.');
  }
});

// ---- сесия по токен --------------------------------------------------------------

test('findSessionByToken: валиден токен -> потребителят; непознат, празен или нетекстов -> null', async () => {
  const { user, token } = await auth.register(fresh());
  assert.deepEqual(await auth.findSessionByToken(token), user);
  assert.equal(await auth.findSessionByToken(`${token}x`), null);
  // Без токен базата не се пита изобщо.
  const noDb = createAuthService(null);
  for (const t of [undefined, null, '', 123]) assert.equal(await noDb.findSessionByToken(t), null);
});

test('изтекла сесия -> null и редът се трие', async () => {
  const { token } = await auth.register(fresh());
  const later = createAuthService(db, { now: () => new Date(Date.now() + SESSION_TTL_MS + 60_000) });
  assert.equal(await later.findSessionByToken(token), null);
  assert.equal(await count('SELECT count(*) AS n FROM sessions WHERE token_hash = $1', [sha256(token)]), 0);
});

// ---- изход -----------------------------------------------------------------------

test('AC-4 изход трие реда от sessions; другите сесии на потребителя остават', async () => {
  const input = fresh();
  const first = await auth.register(input);
  const second = await auth.login({ email: input.email, password: input.password });
  await auth.logout(first.token);
  assert.equal(await count('SELECT count(*) AS n FROM sessions WHERE token_hash = $1', [sha256(first.token)]), 0);
  assert.equal(await auth.findSessionByToken(first.token), null);
  assert.deepEqual(await auth.findSessionByToken(second.token), first.user);
});

test('изход без токен или с непознат токен не хвърля и не трие чужди сесии', async () => {
  const { token } = await auth.register(fresh());
  const before = await count('SELECT count(*) AS n FROM sessions');
  await auth.logout(undefined);
  await auth.logout('');
  await auth.logout('nepoznat-token');
  assert.equal(await count('SELECT count(*) AS n FROM sessions'), before);
  assert.ok(await auth.findSessionByToken(token));
});
