'use strict';
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createDb } = require('../../src/data/db');
const { runMigrations } = require('../../src/data/migrate');

let pglite, db, dir;
beforeEach(() => {
  pglite = new PGlite();
  db = createDb({ pglite });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
});
afterEach(async () => {
  await pglite.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const write = (name, sql) => fs.writeFileSync(path.join(dir, name), sql);
const versions = async () =>
  (await db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);

test('миграциите се прилагат по номер и се записват в schema_migrations', async () => {
  write('002_b.sql', 'ALTER TABLE a ADD COLUMN y int;');
  write('001_a.sql', 'CREATE TABLE a (x int);');
  assert.deepEqual(await runMigrations(db, { dir }), ['001_a', '002_b']);
  assert.deepEqual(await versions(), ['001_a', '002_b']);
});

test('повторно пускане не прилага нищо', async () => {
  write('001_a.sql', 'CREATE TABLE a (x int);');
  await runMigrations(db, { dir });
  assert.deepEqual(await runMigrations(db, { dir }), []);
});

test('миграция с грешка се отменя изцяло, предишните остават', async () => {
  write('001_a.sql', 'CREATE TABLE a (x int);');
  write('002_bad.sql', 'CREATE TABLE b (y int); SELECT * FROM no_such_table;');
  await assert.rejects(runMigrations(db, { dir }), /002_bad/);
  assert.deepEqual(await versions(), ['001_a']);
  const { rows } = await db.query("SELECT to_regclass('b') AS t");
  assert.equal(rows[0].t, null);
});

test('редактирана вече приложена миграция спира migrate', async () => {
  write('001_a.sql', 'CREATE TABLE a (x int);');
  await runMigrations(db, { dir });
  write('001_a.sql', 'CREATE TABLE a (x bigint);');
  await assert.rejects(runMigrations(db, { dir }), /001_a.*checksum/);
});

test('.sql файл с грешно име се отказва, вместо да се пропусне тихо', async () => {
  write('1_a.sql', 'CREATE TABLE a (x int);');
  await assert.rejects(runMigrations(db, { dir }), /1_a\.sql/);
});

test('истинските миграции от migrations/ се прилагат върху празна база', async () => {
  const applied = await runMigrations(db);
  assert.equal(applied[0], '001_users_identities_sessions');
  assert.deepEqual(await runMigrations(db), []);
});

test('migrations/ съдържа 001–004 в този ред', async () => {
  assert.deepEqual(await runMigrations(db), [
    '001_users_identities_sessions', '002_clubs_memberships', '003_tags_events', '004_registrations',
  ]);
});

test('два файла с един и същ номер се отказват', async () => {
  write('001_a.sql', 'CREATE TABLE a (x int);');
  write('001_b.sql', 'CREATE TABLE b (x int);');
  await assert.rejects(runMigrations(db, { dir }), /001_a\.sql.*001_b\.sql/);
});
