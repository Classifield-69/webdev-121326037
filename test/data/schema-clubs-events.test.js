'use strict';
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');

let t;
beforeEach(async () => { t = await newTestDb(); });
afterEach(() => t.close());

const rejectsWithCode = (promise, code) => assert.rejects(promise, (e) => e.code === code);
const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const count = async (table) => (await one(`SELECT count(*)::int AS n FROM ${table}`)).n;

const addUser = (email) =>
  one("INSERT INTO users (email, display_name) VALUES ($1, 'Ана') RETURNING id", [email]).then((r) => r.id);
const addClub = (name = 'Шахмат') =>
  one('INSERT INTO clubs (name) VALUES ($1) RETURNING id', [name]).then((r) => r.id);
const addMember = (userId, clubId, role) => role
  ? t.db.query('INSERT INTO club_memberships (user_id, club_id, role) VALUES ($1, $2, $3)', [userId, clubId, role])
  : t.db.query('INSERT INTO club_memberships (user_id, club_id) VALUES ($1, $2)', [userId, clubId]);
const addEvent = ({ club, by, capacity = 10, title = 'Турнир', summary = 'Кратко', place = 'Зала 1' }) =>
  one(`INSERT INTO events (club_id, created_by, title, summary, starts_at, place, capacity)
       VALUES ($1, $2, $3, $4, now() + interval '7 days', $5, $6) RETURNING id`,
  [club, by, title, summary, place, capacity]).then((r) => r.id);
const register = (userId, eventId) =>
  t.db.query('INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)', [userId, eventId]);

async function fixture() {
  const org = await addUser('org@uni.bg');
  const club = await addClub();
  await addMember(org, club, 'organizer');
  return { org, club };
}

// --- клубове и членства (002) ---

test('схема за AC-14: роля в клуба е само organizer или member, по подразбиране member', async () => {
  const u = await addUser('u@uni.bg');
  const club = await addClub();
  await rejectsWithCode(addMember(u, club, 'admin'), '23514');
  await addMember(u, club);
  assert.equal((await one('SELECT role FROM club_memberships WHERE user_id = $1', [u])).role, 'member');
});

test('потребител членува в един клуб най-много веднъж', async () => {
  const { org, club } = await fixture();
  await rejectsWithCode(addMember(org, club, 'member'), '23505');
});

test('името на клуба е уникално и непразно', async () => {
  await addClub('Шахмат');
  await rejectsWithCode(addClub('Шахмат'), '23505');
  await rejectsWithCode(addClub('   '), '23514');
});

// --- тагове и събития (003) ---

test('схема за AC-12: capacity извън 1–1000 се отказва, границите се приемат', async () => {
  const { org, club } = await fixture();
  for (const capacity of [0, -1, 1001]) {
    await rejectsWithCode(addEvent({ club, by: org, capacity }), '23514');
  }
  await addEvent({ club, by: org, capacity: 1 });
  await addEvent({ club, by: org, capacity: 1000 });
  assert.equal(await count('events'), 2);
});

test('схема за AC-12: събитие без club_id/created_by или с несъществуващ клуб се отказва', async () => {
  const { org, club } = await fixture();
  await rejectsWithCode(addEvent({ club: null, by: org }), '23502');
  await rejectsWithCode(addEvent({ club, by: null }), '23502');
  await rejectsWithCode(addEvent({ club: 999999, by: org }), '23503');
});

test('празно заглавие, резюме или място се отказва', async () => {
  const { org, club } = await fixture();
  await rejectsWithCode(addEvent({ club, by: org, title: '  ' }), '23514');
  await rejectsWithCode(addEvent({ club, by: org, summary: '' }), '23514');
  await rejectsWithCode(addEvent({ club, by: org, place: '' }), '23514');
});

test('потребител, създал събитие, не може да бъде изтрит (RESTRICT)', async () => {
  const { org, club } = await fixture();
  await addEvent({ club, by: org });
  await rejectsWithCode(t.db.query('DELETE FROM users WHERE id = $1', [org]), '23001');
});

test('тагът е с малки букви и уникален; събитие има даден таг най-много веднъж', async () => {
  const { org, club } = await fixture();
  await rejectsWithCode(t.db.query("INSERT INTO tags (name) VALUES ('Спорт')"), '23514');
  const tag = (await one("INSERT INTO tags (name) VALUES ('спорт') RETURNING id")).id;
  await rejectsWithCode(t.db.query("INSERT INTO tags (name) VALUES ('спорт')"), '23505');
  const ev = await addEvent({ club, by: org });
  const link = () => t.db.query('INSERT INTO event_tags (event_id, tag_id) VALUES ($1, $2)', [ev, tag]);
  await link();
  await rejectsWithCode(link(), '23505');
});

// --- записвания (004) ---

test('схема за AC-8: повторно записване за същото събитие се отказва и редовете не растат', async () => {
  const { org, club } = await fixture();
  const ev = await addEvent({ club, by: org });
  await register(org, ev);
  await rejectsWithCode(register(org, ev), '23505');
  assert.equal(await count('registrations'), 1);
});

test('записване за несъществуващо събитие се отказва', async () => {
  const { org } = await fixture();
  await rejectsWithCode(register(org, 999999), '23503');
});

test('изтрито събитие изтрива записванията и таговете си', async () => {
  const { org, club } = await fixture();
  const ev = await addEvent({ club, by: org });
  const tag = (await one("INSERT INTO tags (name) VALUES ('игри') RETURNING id")).id;
  await t.db.query('INSERT INTO event_tags (event_id, tag_id) VALUES ($1, $2)', [ev, tag]);
  await register(org, ev);
  await t.db.query('DELETE FROM events WHERE id = $1', [ev]);
  assert.equal(await count('registrations'), 0);
  assert.equal(await count('event_tags'), 0);
});

test('изтрит клуб изтрива членствата, събитията и записванията си', async () => {
  const { org, club } = await fixture();
  const ev = await addEvent({ club, by: org });
  await register(org, ev);
  await t.db.query('DELETE FROM clubs WHERE id = $1', [club]);
  assert.equal(await count('club_memberships'), 0);
  assert.equal(await count('events'), 0);
  assert.equal(await count('registrations'), 0);
});
