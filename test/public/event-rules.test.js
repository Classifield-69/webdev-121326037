'use strict';
// public/js/event-rules.js: проверката на формата за събитие, полето за отказ от сървъра,
// датата и часа, и черновата от модела (етикет и прилагане) — без DOM.
const test = require('node:test');
const { before } = test;
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let r;
before(async () => {
  r = await import(pathToFileURL(path.join(__dirname, '..', '..', 'public', 'js', 'event-rules.js')).href);
});

const NOW = new Date('2026-12-01T10:00:00Z');
const valid = (over = {}) => ({
  club_id: '3', title: 'Турнир', summary: 'Блиц за всички.', description: '', tags: ['турнир'],
  starts_at: '2026-12-18T19:30', place: 'Зала 201', capacity: '20', ...over,
});

test('AC-17 validateEvent: валидна форма -> няма грешки', () => {
  assert.deepEqual(r.validateEvent(valid(), { now: NOW }), []);
});

test('AC-17 validateEvent: всяка грешка е до своето поле, в реда на формата, с изречението на сървъра', () => {
  const errors = r.validateEvent(valid({
    club_id: '', title: ' ', summary: 'x'.repeat(281), description: 'x'.repeat(5001), starts_at: '',
    place: '', capacity: '0', tags: ['a', 'b', 'c', 'd', 'e', 'f'],
  }), { now: NOW });
  assert.deepEqual(errors.map((e) => e.field),
    ['club_id', 'title', 'summary', 'description', 'starts_at', 'place', 'capacity', 'tags']);
  const by = Object.fromEntries(errors.map((e) => [e.field, e.message]));
  assert.equal(by.title, 'Заглавието трябва да е от 1 до 120 знака.');
  assert.equal(by.summary, 'Резюмето трябва да е от 1 до 280 знака.');
  assert.equal(by.capacity, 'Броят места трябва да е цяло число от 1 до 1000.');
});

test('validateEvent: начало в миналото, капацитет 1001 или дробен, заглавие 121 знака', () => {
  const field = (over) => r.validateEvent(valid(over), { now: NOW }).map((e) => e.field);
  assert.deepEqual(field({ starts_at: '2020-01-01T10:00' }), ['starts_at']);
  assert.equal(r.validateEvent(valid({ starts_at: '2020-01-01T10:00' }), { now: NOW })[0].message, 'Началото трябва да е в бъдещето.');
  assert.deepEqual(field({ capacity: '1001' }), ['capacity']);
  assert.deepEqual(field({ capacity: '2.5' }), ['capacity']);
  assert.deepEqual(field({ title: 'x'.repeat(121) }), ['title']);
  assert.deepEqual(field({ place: 'x'.repeat(201) }), ['place']);
});

test('validateEvent при редакция не иска клуб (клубът на събитието не се сменя)', () => {
  assert.deepEqual(r.validateEvent(valid({ club_id: '' }), { now: NOW, editing: true }), []);
});

test('AC-17 fieldForEvent: отказ от сървъра отива до полето; останалите — към формата', () => {
  assert.equal(r.fieldForEvent('Капацитетът не може да е по-малък от броя на записаните.'), 'capacity'); // AC-18
  assert.equal(r.fieldForEvent('Началото трябва да е в бъдещето.'), 'starts_at');
  assert.equal(r.fieldForEvent('Непознат таг: „x“.'), 'tags');
  assert.equal(r.fieldForEvent('Избери клуб.'), 'club_id');
  assert.equal(r.fieldForEvent('Мястото трябва да е от 1 до 200 знака.'), 'place');
  assert.equal(r.fieldForEvent('Само организатор на клуба може да редактира събитието.'), null);
  assert.equal(r.fieldForEvent('Сървърът не отговаря. Провери връзката и опитай пак.'), null);
});

test('toIso и toLocalInput: datetime-local <-> ISO в часовата зона на браузъра, без загуба', () => {
  const iso = r.toIso('2026-12-18T19:30');
  assert.match(iso, /^2026-12-1\dT\d\d:\d\d:00\.000Z$/);
  assert.equal(r.toLocalInput(iso), '2026-12-18T19:30');
  assert.equal(r.toIso(''), null);
  assert.equal(r.toIso('не е дата'), null);
});

test('eventPayload: тяло за POST (с club_id) и PATCH (без club_id), с числа и ISO дата', () => {
  const created = r.eventPayload(valid({ title: '  Турнир  ' }), { editing: false });
  assert.equal(created.club_id, 3);
  assert.equal(created.title, 'Турнир');
  assert.equal(created.capacity, 20);
  assert.equal(created.starts_at, r.toIso('2026-12-18T19:30'));
  assert.deepEqual(created.tags, ['турнир']);
  assert.equal('club_id' in r.eventPayload(valid(), { editing: true }), false);
});

test('черновата е етикетирана като предложение; fallback казва, че е без модела', () => {
  const model = r.draftNote('model');
  const fallback = r.draftNote('fallback');
  assert.match(model, /Предложение от модела/);
  assert.match(model, /нищо не е записано/i);
  assert.match(fallback, /без модела/i);
  assert.notEqual(model, fallback);
});

test('applyDraft сменя само заглавие, резюме и тагове; останалото от формата остава', () => {
  const before = valid({ description: 'моето описание', place: 'Зала 5' });
  const after = r.applyDraft(before, { title: 'Ново', summary: 'Ново резюме', tags: ['игри'] });
  assert.equal(after.title, 'Ново');
  assert.equal(after.summary, 'Ново резюме');
  assert.deepEqual(after.tags, ['игри']);
  assert.equal(after.description, 'моето описание');
  assert.equal(after.place, 'Зала 5');
  assert.equal(before.title, 'Турнир');
});

test('DRAFT_MAX е 300 като в draftService', () => {
  assert.equal(r.DRAFT_MAX, 300);
});
