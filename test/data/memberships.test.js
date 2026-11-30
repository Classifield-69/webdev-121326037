'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const memberships = require('../../src/data/memberships');

let db;
let close;
before(async () => { ({ db, close } = await newTestDb()); });
after(() => close());

const role = async (userId, clubId) => (await db.query(
  'SELECT role FROM club_memberships WHERE user_id = $1 AND club_id = $2', [userId, clubId])).rows[0]?.role ?? null;

test('makeOrganizer прави потребителя организатор на клуба (нов ред или повишаване от member)', async () => {
  const user = await f.createUser(db);
  const a = await f.createClub(db);
  const b = await f.createClub(db);
  await f.addMember(db, user.id, b.id, 'member');

  assert.equal(await memberships.makeOrganizer(db, user.email, a.name), 'promoted');
  assert.equal(await role(user.id, a.id), 'organizer');
  assert.equal(await memberships.makeOrganizer(db, user.email, b.name), 'promoted');
  assert.equal(await role(user.id, b.id), 'organizer');
});

test('makeOrganizer е идемпотентен: вече организатор -> already', async () => {
  const user = await f.createUser(db);
  const club = await f.createClub(db);
  await f.addMember(db, user.id, club.id, 'organizer');
  assert.equal(await memberships.makeOrganizer(db, user.email, club.name), 'already');
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM club_memberships WHERE club_id = $1', [club.id]), 1);
});

test('makeOrganizer без такъв потребител или клуб не пише нищо', async () => {
  const user = await f.createUser(db);
  const club = await f.createClub(db);
  assert.equal(await memberships.makeOrganizer(db, 'nobody@example.com', club.name), 'no_user');
  assert.equal(await memberships.makeOrganizer(db, user.email, 'Няма го'), 'no_club');
  assert.equal(await role(user.id, club.id), null);
});
