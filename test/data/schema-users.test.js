'use strict';
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');

let t;
beforeEach(async () => { t = await newTestDb(); });
afterEach(() => t.close());

const rejectsWithCode = (promise, code) => assert.rejects(promise, (e) => e.code === code);
const addUser = (email, { name = 'Ана', hash = null } = {}) =>
  t.db.query('INSERT INTO users (email, display_name, password_hash) VALUES ($1, $2, $3) RETURNING id',
    [email, name, hash]).then((r) => r.rows[0].id);
const count = async (table) => (await t.db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const columns = async (table) => (await t.db.query(
  'SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY column_name', [table]
)).rows.map((r) => r.column_name);
const HASH = 'a'.repeat(64);

test('схема за AC-3: втори акаунт със същия имейл се отказва и users не расте', async () => {
  await addUser('ana@uni.bg');
  await rejectsWithCode(addUser('ana@uni.bg'), '23505');
  assert.equal(await count('users'), 1);
});

test('схема за AC-3: ненормализиран имейл се отказва (сервизът пази lower/trim)', async () => {
  await rejectsWithCode(addUser('Ana@uni.bg'), '23514');
  await rejectsWithCode(addUser(' ana@uni.bg'), '23514');
});

test('display_name не може да е празно', async () => {
  await rejectsWithCode(addUser('ana@uni.bg', { name: '' }), '23514');
});

test('схема за AC-1, AC-14: users има само очакваните колони — без парола като текст и без роля', async () => {
  assert.deepEqual(await columns('users'), ['created_at', 'display_name', 'email', 'id', 'password_hash']);
});

test('схема за AC-5: акаунт само с Google има password_hash = NULL', async () => {
  const id = await addUser('g@uni.bg');
  const { rows } = await t.db.query('SELECT password_hash FROM users WHERE id = $1', [id]);
  assert.equal(rows[0].password_hash, null);
});

test('схема за AC-5: една Google идентичност (provider, subject) принадлежи на един акаунт', async () => {
  const a = await addUser('a@uni.bg');
  const b = await addUser('b@uni.bg');
  const add = (u) => t.db.query("INSERT INTO identities (user_id, provider, subject) VALUES ($1, 'google', 'sub-1')", [u]);
  await add(a);
  await rejectsWithCode(add(b), '23505');
});

test('identities приема само provider google', async () => {
  const a = await addUser('a@uni.bg');
  await rejectsWithCode(
    t.db.query("INSERT INTO identities (user_id, provider, subject) VALUES ($1, 'github', 's')", [a]), '23514');
});

test('схема за AC-4: sessions пази само уникален 64-знаков хеш, не самия токен', async () => {
  const a = await addUser('a@uni.bg');
  const add = (hash) => t.db.query(
    "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [a, hash]);
  await add(HASH);
  await rejectsWithCode(add(HASH), '23505');
  await rejectsWithCode(add('abc'), '23514');
  assert.ok(!(await columns('sessions')).includes('token'));
});

test('sessions: expires_at трябва да е след created_at', async () => {
  const a = await addUser('a@uni.bg');
  await rejectsWithCode(t.db.query(
    "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() - interval '1 hour')", [a, HASH]),
  '23514');
});

test('изтрит потребител изтрива сесиите и идентичностите си', async () => {
  const a = await addUser('a@uni.bg');
  await t.db.query("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [a, HASH]);
  await t.db.query("INSERT INTO identities (user_id, provider, subject) VALUES ($1, 'google', 's')", [a]);
  await t.db.query('DELETE FROM users WHERE id = $1', [a]);
  assert.equal(await count('sessions'), 0);
  assert.equal(await count('identities'), 0);
});
