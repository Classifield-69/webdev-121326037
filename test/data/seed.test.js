'use strict';
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const { runSeed, CLUBS, TAGS } = require('../../src/data/seed');

let t;
beforeEach(async () => { t = await newTestDb(); });
afterEach(() => t.close());

const count = async (table) => (await t.db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

test('seed добавя всички клубове и тагове', async () => {
  assert.deepEqual(await runSeed(t.db), { clubs: CLUBS.length, tags: TAGS.length });
  assert.equal(await count('clubs'), CLUBS.length);
  assert.equal(await count('tags'), TAGS.length);
});

test('повторен seed не добавя и не дублира нищо', async () => {
  await runSeed(t.db);
  assert.deepEqual(await runSeed(t.db), { clubs: 0, tags: 0 });
  assert.equal(await count('clubs'), CLUBS.length);
  assert.equal(await count('tags'), TAGS.length);
});

test('seed не презаписва вече съществуващ клуб', async () => {
  await t.db.query('INSERT INTO clubs (name, description) VALUES ($1, $2)', [CLUBS[0].name, 'Ръчно променено']);
  const result = await runSeed(t.db);
  assert.equal(result.clubs, CLUBS.length - 1);
  const { rows } = await t.db.query('SELECT description FROM clubs WHERE name = $1', [CLUBS[0].name]);
  assert.equal(rows[0].description, 'Ръчно променено');
});

test('seed не създава потребители, членства, събития и записвания (те са от Фаза 4)', async () => {
  await runSeed(t.db);
  for (const table of ['users', 'club_memberships', 'events', 'registrations']) {
    assert.equal(await count(table), 0, table);
  }
});
