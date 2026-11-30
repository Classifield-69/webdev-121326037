'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const { createClubService } = require('../../src/services/clubService');
const { ServiceError } = require('../../src/services/errors');

let db;
let close;
let clubs;
before(async () => {
  ({ db, close } = await newTestDb());
  clubs = createClubService(db);
});
after(() => close());

const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});
const memberships = (userId, clubId) => f.count(db,
  'SELECT count(*) AS n FROM club_memberships WHERE user_id = $1 AND club_id = $2', [userId, clubId]);

test('list връща всички клубове по име с my_role: organizer, member или null', async () => {
  const user = await f.createUser(db);
  const a = await f.createClub(db, { name: 'Б клуб' });
  const b = await f.createClub(db, { name: 'А клуб' });
  const c = await f.createClub(db, { name: 'В клуб' });
  await f.addMember(db, user.id, a.id, 'organizer');
  await f.addMember(db, user.id, b.id, 'member');

  const list = await clubs.list(user);
  assert.deepEqual(list.map((x) => x.name), ['А клуб', 'Б клуб', 'В клуб']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['description', 'id', 'my_role', 'name']);
  assert.deepEqual(list.map((x) => [x.id, x.my_role]), [[b.id, 'member'], [a.id, 'organizer'], [c.id, null]]);
});

test('join записва членство с роля member и връща клуба с my_role', async () => {
  const user = await f.createUser(db);
  const club = await f.createClub(db);
  const result = await clubs.join(user, club.id);
  assert.equal(result.id, club.id);
  assert.equal(result.my_role, 'member');
  const { rows } = await db.query('SELECT role FROM club_memberships WHERE user_id = $1 AND club_id = $2', [user.id, club.id]);
  assert.deepEqual(rows, [{ role: 'member' }]);
});

test('повторно присъединяване -> conflict „Вече си член на този клуб.“, без нов ред; организаторът остава организатор', async () => {
  const user = await f.createUser(db);
  const club = await f.createClub(db);
  await f.addMember(db, user.id, club.id, 'organizer');
  await rejectsWith(clubs.join(user, club.id), 'conflict', 'Вече си член на този клуб.');
  const { rows } = await db.query('SELECT role FROM club_memberships WHERE user_id = $1 AND club_id = $2', [user.id, club.id]);
  assert.deepEqual(rows, [{ role: 'organizer' }]);
});

test('join в несъществуващ клуб или с невалидно id -> not_found „Няма такъв клуб.“', async () => {
  const user = await f.createUser(db);
  for (const id of [2147483647, 0, -1, 1.5, '1', null, undefined, 2147483648]) {
    await rejectsWith(clubs.join(user, id), 'not_found', 'Няма такъв клуб.');
  }
});

test('без потребител list и join -> unauthorized „Влез в профила си.“', async () => {
  const club = await f.createClub(db);
  await rejectsWith(clubs.list(null), 'unauthorized', 'Влез в профила си.');
  await rejectsWith(clubs.join(null, club.id), 'unauthorized', 'Влез в профила си.');
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM club_memberships WHERE club_id = $1', [club.id]), 0);
});

test('join не пипа членствата на други потребители', async () => {
  const user = await f.createUser(db);
  const other = await f.createUser(db);
  const club = await f.createClub(db);
  await clubs.join(user, club.id);
  assert.equal(await memberships(user.id, club.id), 1);
  assert.equal(await memberships(other.id, club.id), 0);
});
