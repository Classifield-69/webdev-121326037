'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const { createEventService } = require('../../src/services/eventService');
const { ServiceError } = require('../../src/services/errors');

const NOW = new Date('2027-03-01T12:00:00.000Z');
const FORBIDDEN_EDIT = 'Само организатор на клуба може да редактира събитието.';
const FORBIDDEN_CREATE = 'Само организатор на клуба може да създава събития.';
const BELOW = 'Капацитетът не може да е по-малък от броя на записаните.';
const LIST_KEYS = ['capacity', 'club_id', 'club_name', 'free_seats', 'id', 'is_registered', 'place', 'starts_at',
  'summary', 'tags', 'title'];
const FULL_KEYS = [...LIST_KEYS, 'description'].sort();

let db;
let close;
let events;
before(async () => {
  ({ db, close } = await newTestDb());
  events = createEventService(db, { now: () => NOW });
  for (const tag of ['спорт', 'музика', 'игри', 'турнир', 'лекция', 'наука']) await f.createTag(db, tag);
});
after(() => close());

const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});
const eventRow = async (id) => (await db.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const eventTags = async (id) => (await db.query(
  'SELECT t.name FROM event_tags et JOIN tags t ON t.id = et.tag_id WHERE et.event_id = $1 ORDER BY t.name', [id],
)).rows.map((r) => r.name);
const eventsOfClub = (clubId) => f.count(db, 'SELECT count(*) AS n FROM events WHERE club_id = $1', [clubId]);

// Клуб с организатор и член; всеки тест си прави свой, за да не си пречат.
async function setup() {
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const member = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id, 'member');
  return { club, organizer, member };
}
const valid = (over = {}) => ({
  title: '  Турнир по шах  ', summary: 'Открит турнир за всички', description: 'Носете си часовник.',
  tags: ['турнир', 'игри'], starts_at: '2027-04-01T16:00:00Z', place: 'Зала 205', capacity: 20, ...over,
});

// ---- AC-2: предстоящи събития ------------------------------------------------------

test('AC-2 listUpcoming връща само бъдещите събития, по начало, с клуб, място, тагове и свободни места', async () => {
  const { club, organizer, member } = await setup();
  const other = await f.createUser(db);
  const later = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, 2 * f.DAY),
    capacity: 5, tags: ['музика', 'игри'] });
  const sooner = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, 1000),
    capacity: 3 });
  await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, -f.DAY) });   // минало
  await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: NOW });                 // започва сега
  await f.register(db, member.id, later);
  await f.register(db, other.id, later);

  const list = await events.listUpcoming(member, { clubId: club.id });
  assert.deepEqual(list.map((e) => e.id), [sooner, later]);
  assert.deepEqual(Object.keys(list[0]).sort(), LIST_KEYS);
  const e = list[1];
  assert.equal(e.club_id, club.id);
  assert.equal(e.club_name, club.name);
  assert.equal(e.place, 'Зала 1');
  assert.equal(e.starts_at, f.at(NOW, 2 * f.DAY).toISOString());
  assert.deepEqual(e.tags, ['игри', 'музика']);
  assert.equal(e.capacity, 5);
  assert.equal(e.free_seats, 3);                       // 5 − 2 реда в registrations
  assert.equal(e.is_registered, true);
  assert.deepEqual(list[0].tags, []);
  assert.equal(list[0].free_seats, 3);
  assert.equal(list[0].is_registered, false);
});

test('AC-2 без филтър се виждат събития и от клубове, в които потребителят не членува', async () => {
  const { club, organizer } = await setup();
  const stranger = await f.createUser(db);
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, f.DAY) });
  const list = await events.listUpcoming(stranger);
  assert.ok(list.some((e) => e.id === id));
});

test('AC-2 limit ограничава броя; по подразбиране са най-много 50', async () => {
  const { club, organizer, member } = await setup();
  for (let i = 0; i < 51; i++) {
    await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, (i + 1) * 60000) });
  }
  assert.equal((await events.listUpcoming(member, { clubId: club.id })).length, 50);
  const two = await events.listUpcoming(member, { clubId: club.id, limit: 2 });
  assert.equal(two.length, 2);
  assert.ok(two[0].starts_at < two[1].starts_at);
});

test('AC-2 невалиден клуб или limit -> validation; несъществуващ клуб -> празен списък', async () => {
  const user = await f.createUser(db);
  for (const clubId of [0, -3, 1.5, '2', Number.NaN, 2147483648]) {
    await rejectsWith(events.listUpcoming(user, { clubId }), 'validation', 'Невалиден клуб.');
  }
  for (const limit of [0, 51, 2.5, '10', Number.NaN]) {
    await rejectsWith(events.listUpcoming(user, { limit }), 'validation', 'Броят трябва да е цяло число от 1 до 50.');
  }
  assert.deepEqual(await events.listUpcoming(user, { clubId: 2147483647 }), []);
});

test('без потребител listUpcoming, get, create и update -> unauthorized', async () => {
  const msg = 'Влез в профила си.';
  await rejectsWith(events.listUpcoming(null), 'unauthorized', msg);
  await rejectsWith(events.get(null, 1), 'unauthorized', msg);
  await rejectsWith(events.create(null, 1, valid()), 'unauthorized', msg);
  await rejectsWith(events.update(undefined, 1, { title: 'x' }), 'unauthorized', msg);
});

test('get връща събитието с описание; липсващо или невалидно id -> not_found', async () => {
  const { club, organizer, member } = await setup();
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: f.at(NOW, -f.DAY) });
  const e = await events.get(member, id);
  assert.deepEqual(Object.keys(e).sort(), FULL_KEYS);
  assert.equal(e.description, 'Описание');
  for (const bad of [2147483647, 0, 'abc', null]) {
    await rejectsWith(events.get(member, bad), 'not_found', 'Няма такова събитие.');
  }
});

// ---- AC-12: създаване -----------------------------------------------------------------

test('AC-12 организатор създава събитие -> ред в events с club_id и created_by, таговете в event_tags', async () => {
  const { club, organizer } = await setup();
  const e = await events.create(organizer, club.id, valid());
  assert.deepEqual(Object.keys(e).sort(), FULL_KEYS);
  assert.equal(e.title, 'Турнир по шах');
  assert.equal(e.free_seats, 20);
  assert.deepEqual(e.tags, ['игри', 'турнир']);

  const row = await eventRow(e.id);
  assert.equal(row.club_id, club.id);
  assert.equal(row.created_by, organizer.id);
  assert.equal(row.title, 'Турнир по шах');
  assert.equal(row.summary, 'Открит турнир за всички');
  assert.equal(row.description, 'Носете си часовник.');
  assert.equal(row.place, 'Зала 205');
  assert.equal(row.capacity, 20);
  assert.equal(new Date(row.starts_at).toISOString(), '2027-04-01T16:00:00.000Z');
  assert.deepEqual(await eventTags(e.id), ['игри', 'турнир']);
});

test('AC-12 описание и тагове не са задължителни; повторени тагове се броят веднъж; капацитет 1 и 1000', async () => {
  const { club, organizer } = await setup();
  const { description, tags, ...rest } = valid(); // eslint-disable-line no-unused-vars
  const a = await events.create(organizer, club.id, { ...rest, capacity: 1 });
  assert.equal(a.description, '');
  assert.deepEqual(a.tags, []);
  const b = await events.create(organizer, club.id, valid({ capacity: 1000, tags: ['спорт', 'спорт'],
    starts_at: '2027-04-01T19:00:00+03:00' }));
  assert.deepEqual(await eventTags(b.id), ['спорт']);
  assert.equal(b.starts_at, '2027-04-01T16:00:00.000Z');
});

test('AC-12 член на клуба, чужд потребител и организатор на друг клуб -> forbidden и няма нов ред', async () => {
  const { club, member } = await setup();
  const stranger = await f.createUser(db);
  const otherOrg = (await setup()).organizer;
  for (const user of [member, stranger, otherOrg]) {
    await rejectsWith(events.create(user, club.id, valid()), 'forbidden', FORBIDDEN_CREATE);
    // правата се проверяват преди полетата
    await rejectsWith(events.create(user, club.id, {}), 'forbidden', FORBIDDEN_CREATE);
  }
  assert.equal(await eventsOfClub(club.id), 0);
});

test('AC-12 липсващ клуб -> not_found; невалиден club_id -> validation „Избери клуб.“', async () => {
  const { organizer } = await setup();
  await rejectsWith(events.create(organizer, 2147483647, valid()), 'not_found', 'Няма такъв клуб.');
  for (const bad of [undefined, null, 0, '1', 1.2]) {
    await rejectsWith(events.create(organizer, bad, valid()), 'validation', 'Избери клуб.');
  }
});

test('AC-12 невалидни полета -> validation с изречение за полето и няма нов ред', async () => {
  const { club, organizer } = await setup();
  const cases = [
    [{ title: '   ' }, 'Заглавието трябва да е от 1 до 120 знака.'],
    [{ title: 'a'.repeat(121) }, 'Заглавието трябва да е от 1 до 120 знака.'],
    [{ title: 5 }, 'Заглавието трябва да е от 1 до 120 знака.'],
    [{ title: undefined }, 'Заглавието трябва да е от 1 до 120 знака.'],
    [{ summary: '' }, 'Резюмето трябва да е от 1 до 280 знака.'],
    [{ summary: 'a'.repeat(281) }, 'Резюмето трябва да е от 1 до 280 знака.'],
    [{ description: 'a'.repeat(5001) }, 'Описанието може да е най-много 5000 знака.'],
    [{ description: 7 }, 'Описанието може да е най-много 5000 знака.'],
    [{ place: ' ' }, 'Мястото трябва да е от 1 до 200 знака.'],
    [{ place: 'a'.repeat(201) }, 'Мястото трябва да е от 1 до 200 знака.'],
    [{ capacity: 0 }, 'Капацитетът трябва да е цяло число от 1 до 1000.'],
    [{ capacity: 1001 }, 'Капацитетът трябва да е цяло число от 1 до 1000.'],
    [{ capacity: 2.5 }, 'Капацитетът трябва да е цяло число от 1 до 1000.'],
    [{ capacity: '10' }, 'Капацитетът трябва да е цяло число от 1 до 1000.'],
    [{ capacity: undefined }, 'Капацитетът трябва да е цяло число от 1 до 1000.'],
    [{ starts_at: '2027-04-01T16:00' }, 'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: '2027-13-45T16:00:00Z' }, 'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: '2027-02-30T10:00:00Z' }, 'Началото трябва да е дата и час в ISO формат с часова зона.'], // V8 го прави 2 март
    [{ starts_at: '2027-04-01T24:00:00Z' }, 'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: '2027-04-01T16:00:00+25:00' }, 'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: 'утре' },'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: 1800000000000 }, 'Началото трябва да е дата и час в ISO формат с часова зона.'],
    [{ starts_at: '2027-03-01T12:00:00Z' }, 'Началото трябва да е в бъдещето.'],   // точно сега
    [{ starts_at: '2026-01-01T00:00:00Z' }, 'Началото трябва да е в бъдещето.'],
    [{ tags: 'спорт' }, 'Таговете трябва да са списък от най-много 5 имена.'],
    [{ tags: ['спорт', 3] }, 'Таговете трябва да са списък от най-много 5 имена.'],
    [{ tags: ['  '] }, 'Таговете трябва да са списък от най-много 5 имена.'],
    [{ tags: ['a'.repeat(31)] }, 'Таговете трябва да са списък от най-много 5 имена.'],
    [{ tags: ['спорт', 'музика', 'игри', 'турнир', 'лекция', 'наука'] }, 'Таговете трябва да са списък от най-много 5 имена.'],
    [{ tags: ['спорт', 'готвене'] }, 'Непознат таг: „готвене“.'],
  ];
  for (const [over, message] of cases) {
    await rejectsWith(events.create(organizer, club.id, valid(over)), 'validation', message);
  }
  for (const data of [null, [], 'текст']) {
    await rejectsWith(events.create(organizer, club.id, data), 'validation', 'Невалидни данни за събитието.');
  }
  assert.equal(await eventsOfClub(club.id), 0);
});

test('AC-12 таговете се приемат без значение от главни букви и интервали', async () => {
  const { club, organizer } = await setup();
  const e = await events.create(organizer, club.id, valid({ tags: [' Спорт '] }));
  assert.deepEqual(e.tags, ['спорт']);
});

// ---- AC-18: редакция -------------------------------------------------------------------

async function withEvent(over = {}) {
  const ctx = await setup();
  const id = await f.createEvent(db, { clubId: ctx.club.id, createdBy: ctx.organizer.id,
    startsAt: f.at(NOW, 7 * f.DAY), capacity: 10, tags: ['спорт'], ...over });
  return { ...ctx, id };
}

test('AC-18 организатор редактира всички полета -> 200 и редът в events е променен', async () => {
  const { organizer, id } = await withEvent();
  const before = await eventRow(id);
  const e = await events.update(organizer, id, {
    title: 'Ново', summary: 'Ново резюме', description: 'Ново описание', tags: ['музика', 'наука'],
    starts_at: '2027-05-01T10:00:00Z', place: 'Аула', capacity: 1000,
  });
  assert.deepEqual(Object.keys(e).sort(), FULL_KEYS);
  const row = await eventRow(id);
  assert.equal(row.title, 'Ново');
  assert.equal(row.summary, 'Ново резюме');
  assert.equal(row.description, 'Ново описание');
  assert.equal(row.place, 'Аула');
  assert.equal(row.capacity, 1000);
  assert.equal(new Date(row.starts_at).toISOString(), '2027-05-01T10:00:00.000Z');
  assert.equal(new Date(row.updated_at).toISOString(), NOW.toISOString());
  assert.equal(row.club_id, before.club_id);
  assert.equal(row.created_by, before.created_by);
  assert.deepEqual(await eventTags(id), ['музика', 'наука']);
  assert.deepEqual(e.tags, ['музика', 'наука']);
});

test('AC-18 частична редакция сменя само подадените полета; club_id и created_by се игнорират', async () => {
  const { organizer, id } = await withEvent();
  const other = await f.createClub(db);
  const before = await eventRow(id);
  await events.update(organizer, id, { place: 'Двор', club_id: other.id, created_by: 1 });
  const row = await eventRow(id);
  assert.equal(row.place, 'Двор');
  for (const col of ['title', 'summary', 'description', 'capacity', 'club_id', 'created_by']) {
    assert.deepEqual(row[col], before[col], col);
  }
  assert.deepEqual(row.starts_at, before.starts_at);
  assert.deepEqual(await eventTags(id), ['спорт']);
  await events.update(organizer, id, { tags: [] });
  assert.deepEqual(await eventTags(id), []);
});

test('AC-18 член или организатор на друг клуб -> forbidden „Само организатор на клуба може да редактира събитието.“ и редът не се променя', async () => {
  const { member, id } = await withEvent();
  const otherOrg = (await setup()).organizer;
  const stranger = await f.createUser(db);
  const before = await eventRow(id);
  for (const user of [member, otherOrg, stranger]) {
    await rejectsWith(events.update(user, id, { title: 'Хак' }), 'forbidden', FORBIDDEN_EDIT);
    await rejectsWith(events.update(user, id, {}), 'forbidden', FORBIDDEN_EDIT);
  }
  assert.deepEqual(await eventRow(id), before);
});

test('AC-18 капацитет под броя на записаните -> conflict и редът не се променя; равен на броя е позволен', async () => {
  const { organizer, member, id } = await withEvent({ capacity: 5 });
  const other = await f.createUser(db);
  await f.register(db, member.id, id);
  await f.register(db, other.id, id);
  const before = await eventRow(id);
  await rejectsWith(events.update(organizer, id, { capacity: 1, title: 'Не' }), 'conflict', BELOW);
  assert.deepEqual(await eventRow(id), before);
  const e = await events.update(organizer, id, { capacity: 2 });
  assert.equal(e.capacity, 2);
  assert.equal(e.free_seats, 0);
});

test('AC-18 редакция: липсващо събитие -> not_found, празно тяло -> validation, невалидно поле -> validation', async () => {
  const { organizer, id } = await withEvent();
  const before = await eventRow(id);
  for (const bad of [2147483647, -1, 'x']) {
    await rejectsWith(events.update(organizer, bad, { title: 'x' }), 'not_found', 'Няма такова събитие.');
  }
  await rejectsWith(events.update(organizer, id, {}), 'validation', 'Няма какво да се промени.');
  await rejectsWith(events.update(organizer, id, { club_id: 3 }), 'validation', 'Няма какво да се промени.');
  await rejectsWith(events.update(organizer, id, null), 'validation', 'Невалидни данни за събитието.');
  await rejectsWith(events.update(organizer, id, { capacity: 0 }), 'validation',
    'Капацитетът трябва да е цяло число от 1 до 1000.');
  await rejectsWith(events.update(organizer, id, { starts_at: '2027-02-01T00:00:00Z' }), 'validation',
    'Началото трябва да е в бъдещето.');
  await rejectsWith(events.update(organizer, id, { tags: ['готвене'] }), 'validation', 'Непознат таг: „готвене“.');
  assert.deepEqual(await eventRow(id), before);
});

test('AC-18 започнало събитие не се редактира -> conflict', async () => {
  const { organizer, id } = await withEvent({ startsAt: NOW });
  await rejectsWith(events.update(organizer, id, { title: 'Късно' }), 'conflict',
    'Събитието вече е започнало и не може да се редактира.');
});
