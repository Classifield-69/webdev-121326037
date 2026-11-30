'use strict';
// Правилата за записване в PGlite. PGlite има една връзка и сериализира транзакциите,
// затова истинската проверка на AC-8 с две едновременни заявки е в registrationService.pg.test.js.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const registrationsData = require('../../src/data/registrations');
const { createRegistrationService } = require('../../src/services/registrationService');
const { ServiceError } = require('../../src/services/errors');

const NOW = new Date('2027-03-01T12:00:00.000Z');
const MSG = {
  full: 'Събитието е пълно.',
  already: 'Вече си записан за това събитие.',
  started: 'Събитието вече е започнало.',
  notMember: 'Присъедини се към клуба, за да се запишеш.',
  noEvent: 'Няма такова събитие.',
  notRegistered: 'Не си записан за това събитие.',
};

let db;
let close;
let regs;
before(async () => {
  ({ db, close } = await newTestDb());
  regs = createRegistrationService(db, { now: () => NOW });
});
after(() => close());

const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});
const isRegistered = async (userId, eventId) => (await f.count(db,
  'SELECT count(*) AS n FROM registrations WHERE user_id = $1 AND event_id = $2', [userId, eventId])) === 1;

// Клуб с организатор, двама членове и събитие след седмица.
async function setup({ capacity = 10, startsAt = f.at(NOW, 7 * f.DAY) } = {}) {
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const member = await f.createUser(db);
  const member2 = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id);
  await f.addMember(db, member2.id, club.id);
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt, capacity });
  return { club, organizer, member, member2, id };
}

// ---- записване ------------------------------------------------------------------------

test('AC-6 член се записва за бъдещо събитие със свободни места -> ред в registrations, free_seats намалява с 1', async () => {
  const { member, id } = await setup({ capacity: 3 });
  const event = await regs.register(member, id);
  assert.equal(event.id, id);
  assert.equal(event.free_seats, 2);
  assert.equal(event.is_registered, true);
  assert.equal(event.starts_at, f.at(NOW, 7 * f.DAY).toISOString());
  assert.equal(await isRegistered(member.id, id), true);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-6 организаторът на клуба също може да се запише', async () => {
  const { organizer, id } = await setup();
  await regs.register(organizer, id);
  assert.equal(await isRegistered(organizer.id, id), true);
});

test('AC-7 записване за пълно събитие -> conflict „Събитието е пълно.“ и няма нов ред', async () => {
  const { member, member2, id } = await setup({ capacity: 1 });
  await f.register(db, member2.id, id);
  await rejectsWith(regs.register(member, id), 'conflict', MSG.full);
  assert.equal(await isRegistered(member.id, id), false);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-8 повторно записване -> conflict „Вече си записан за това събитие.“ и редът е един', async () => {
  const { member, id } = await setup();
  await regs.register(member, id);
  await rejectsWith(regs.register(member, id), 'conflict', MSG.already);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-8 вече записан за пълно събитие получава „Вече си записан…“, не „пълно“', async () => {
  const { member, id } = await setup({ capacity: 1 });
  await regs.register(member, id);
  await rejectsWith(regs.register(member, id), 'conflict', MSG.already);
});

test('AC-8 последното място: от двама кандидати точно един се записва, редовете не надвишават capacity', async () => {
  const { member, member2, id } = await setup({ capacity: 1 });
  const results = await Promise.allSettled([regs.register(member, id), regs.register(member2, id)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.message, MSG.full);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-8 ако проверката е изпреварена и INSERT удари PK (23505) -> пак „Вече си записан…“', async (t) => {
  const { member, id } = await setup();
  await f.register(db, member.id, id);
  // Симулира надпревара: проверката „вече записан“ не вижда реда, но PRIMARY KEY го пази.
  t.mock.method(registrationsData, 'exists', async () => false);
  await rejectsWith(regs.register(member, id), 'conflict', MSG.already);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('друга грешка от базата при записване не се превръща в 409', async (t) => {
  const { member, id } = await setup();
  const boom = new Error('връзката падна');
  t.mock.method(registrationsData, 'insert', async () => { throw boom; });
  await assert.rejects(regs.register(member, id), (err) => err === boom);
  assert.equal(await f.registrationsOf(db, id), 0);
});

test('AC-9 записване за започнало събитие -> conflict „Събитието вече е започнало.“; и точно в началото', async () => {
  for (const startsAt of [f.at(NOW, -f.DAY), NOW]) {
    const { member, id } = await setup({ startsAt });
    await rejectsWith(regs.register(member, id), 'conflict', MSG.started);
    assert.equal(await f.registrationsOf(db, id), 0);
  }
});

test('AC-10 записване за събитие на клуб, на който не си член -> forbidden и няма нов ред', async () => {
  const { id } = await setup();
  const stranger = await f.createUser(db);
  const otherClub = await f.createClub(db);
  await f.addMember(db, stranger.id, otherClub.id, 'organizer'); // организатор другаде не помага
  await rejectsWith(regs.register(stranger, id), 'forbidden', MSG.notMember);
  assert.equal(await f.registrationsOf(db, id), 0);
});

test('AC-10 членството се проверява преди „започнало“ и „пълно“', async () => {
  const { id } = await setup({ startsAt: f.at(NOW, -f.DAY), capacity: 1 });
  const stranger = await f.createUser(db);
  await rejectsWith(regs.register(stranger, id), 'forbidden', MSG.notMember);
});

test('записване: липсващо събитие или невалидно id -> not_found; без потребител -> unauthorized', async () => {
  const { member } = await setup();
  for (const bad of [2147483647, 0, 'abc', Number.NaN, undefined]) {
    await rejectsWith(regs.register(member, bad), 'not_found', MSG.noEvent);
  }
  await rejectsWith(regs.register(null, 1), 'unauthorized', 'Влез в профила си.');
});

// ---- отписване ------------------------------------------------------------------------

test('AC-11 отписване -> редът изчезва и мястото се освобождава', async () => {
  const { member, member2, id } = await setup({ capacity: 2 });
  await regs.register(member, id);
  await regs.register(member2, id);
  assert.equal(await regs.cancel(member, id), undefined);
  assert.equal(await isRegistered(member.id, id), false);
  assert.equal(await isRegistered(member2.id, id), true);
  const [event] = (await regs.listMine(member2)).filter((e) => e.id === id);
  assert.equal(event.free_seats, 1);
  // освободеното място може да се заеме отново
  await regs.register(member, id);
  assert.equal(await f.registrationsOf(db, id), 2);
});

test('AC-11 отписване без записване -> not_found „Не си записан за това събитие.“', async () => {
  const { member, member2, id } = await setup();
  await regs.register(member2, id);
  await rejectsWith(regs.cancel(member, id), 'not_found', MSG.notRegistered);
  assert.equal(await f.registrationsOf(db, id), 1);
});

test('AC-11 отписване от започнало събитие -> conflict и редът остава', async () => {
  const { member, id } = await setup({ startsAt: f.at(NOW, -f.DAY) });
  await f.register(db, member.id, id);
  await rejectsWith(regs.cancel(member, id), 'conflict', MSG.started);
  assert.equal(await isRegistered(member.id, id), true);
});

test('отписване: липсващо събитие или невалидно id -> not_found; без потребител -> unauthorized', async () => {
  const { member } = await setup();
  for (const bad of [2147483647, -5, '1']) {
    await rejectsWith(regs.cancel(member, bad), 'not_found', MSG.noEvent);
  }
  await rejectsWith(regs.cancel(undefined, 1), 'unauthorized', 'Влез в профила си.');
});

// ---- моите записвания -----------------------------------------------------------------

test('listMine връща само моите предстоящи записвания, по начало, с is_registered', async () => {
  const a = await setup({ startsAt: f.at(NOW, 5 * f.DAY) });
  const club = a.club;
  const later = a.id;
  const sooner = await f.createEvent(db, { clubId: club.id, createdBy: a.organizer.id, startsAt: f.at(NOW, f.DAY) });
  const past = await f.createEvent(db, { clubId: club.id, createdBy: a.organizer.id, startsAt: f.at(NOW, -f.DAY) });
  const notMine = await f.createEvent(db, { clubId: club.id, createdBy: a.organizer.id, startsAt: f.at(NOW, 2 * f.DAY) });
  for (const id of [later, sooner, past]) await f.register(db, a.member.id, id);
  await f.register(db, a.member2.id, notMine);

  const mine = await regs.listMine(a.member);
  assert.deepEqual(mine.map((e) => e.id), [sooner, later]);
  assert.ok(mine.every((e) => e.is_registered === true));
  assert.equal(typeof mine[0].starts_at, 'string');
  assert.deepEqual(await regs.listMine(await f.createUser(db)), []);
  await rejectsWith(regs.listMine(null), 'unauthorized', 'Влез в профила си.');
});
