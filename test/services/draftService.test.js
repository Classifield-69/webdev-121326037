'use strict';
// draftService (C2): права, проверка на входа, проверка на отговора на модела срещу tags
// и резервна чернова при всеки отказ. Моделът е фалшив обект — тестът не вика доставчика.
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const { createDraftService } = require('../../src/services/draftService');
const { fallbackDraft } = require('../../src/services/draftFallback');
const { ModelError } = require('../../src/model/geminiClient');
const { ServiceError } = require('../../src/services/errors');

const TAGS = ['спорт', 'музика', 'турнир', 'лекция', 'наука', 'игри'];
const TEXT = 'Шахматен турнир за начинаещи в петък вечер в зала 210';
const MSG = {
  text: 'Опиши събитието с едно изречение до 300 знака.',
  forbidden: 'Само организатор на клуб може да прави чернови.',
  login: 'Влез в профила си.',
};

let db;
let close;
let organizer;
let member;
before(async () => {
  ({ db, close } = await newTestDb());
  for (const tag of TAGS) await f.createTag(db, tag);
  const club = await f.createClub(db);
  organizer = await f.createUser(db);
  member = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, member.id, club.id);
});
after(() => close());

// Фалшив модел: записва с какво е извикан и връща (или хвърля) подаденото.
function fakeModel(result) {
  const calls = [];
  return {
    calls,
    async draft(input) {
      calls.push(input);
      if (result instanceof Error) throw result;
      return typeof result === 'function' ? result(input) : result;
    },
  };
}
const quietLog = () => { const lines = []; const log = (s) => lines.push(s); log.lines = lines; return log; };

const rejectsWith = (promise, kind, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ServiceError, err.stack);
  assert.equal(err.kind, kind);
  assert.equal(err.message, message);
  return true;
});

test('AC-19 без модел (няма GEMINI_API_KEY) -> резервна чернова, source "fallback", тагове само от tags', async () => {
  const drafts = createDraftService(db, { model: null, log: quietLog() });
  const out = await drafts.draft(organizer, TEXT);
  assert.equal(out.source, 'fallback');
  assert.deepEqual(out.draft, fallbackDraft(TEXT, TAGS));
  assert.deepEqual(out.draft.tags, ['турнир']);
});

test('AC-19 моделът отговаря -> source "model"; моделът получава само описанието и имената на таговете', async () => {
  const model = fakeModel({ title: 'Шахматен турнир за начинаещи', summary: 'Турнир в петък.', tags: ['турнир', 'игри'] });
  const out = await createDraftService(db, { model, log: quietLog() }).draft(organizer, `  ${TEXT}  `);
  assert.deepEqual(out, {
    source: 'model',
    draft: { title: 'Шахматен турнир за начинаещи', summary: 'Турнир в петък.', tags: ['турнир', 'игри'] },
  });
  assert.deepEqual(model.calls, [{ text: TEXT, tags: TAGS }]);
});

test('AC-19 таговете от модела се проверяват срещу tags: непознатите се махат, главни букви и повторения се оправят, най-много 5', async () => {
  const model = fakeModel({ title: 'З', summary: 'Р',
    tags: ['Турнир', 'измислен', 'турнир', ' спорт ', 42, 'музика', 'лекция', 'наука', 'игри'] });
  const out = await createDraftService(db, { model, log: quietLog() }).draft(organizer, TEXT);
  assert.equal(out.source, 'model');
  assert.deepEqual(out.draft.tags, ['турнир', 'спорт', 'музика', 'лекция', 'наука']);
});

test('AC-19 заглавие и резюме от модела се режат до 120 и 280 знака', async () => {
  const model = fakeModel({ title: `  ${'заглавие '.repeat(30)}`, summary: 'резюме '.repeat(80), tags: [] });
  const { draft } = await createDraftService(db, { model, log: quietLog() }).draft(organizer, TEXT);
  assert.ok(draft.title.length <= 120 && draft.title.length > 100, `${draft.title.length}`);
  assert.ok(draft.summary.length <= 280 && draft.summary.length > 250, `${draft.summary.length}`);
  assert.ok(!draft.title.startsWith(' '));
});

test('AC-19 таговете липсват или не са списък -> черновата е от модела, но без тагове', async () => {
  const model = fakeModel({ title: 'З', summary: 'Р', tags: 'турнир' });
  const out = await createDraftService(db, { model, log: quietLog() }).draft(organizer, TEXT);
  assert.deepEqual(out, { source: 'model', draft: { title: 'З', summary: 'Р', tags: [] } });
});

test('AC-19 грешен отговор на модела (без заглавие, празно резюме, не обект) -> резервна чернова', async () => {
  for (const bad of [{ summary: 'Р', tags: [] }, { title: 'З', summary: '   ', tags: [] }, null, ['З'], 'текст',
    { title: 5, summary: 'Р' }]) {
    const log = quietLog();
    const out = await createDraftService(db, { model: fakeModel(bad), log }).draft(organizer, TEXT);
    assert.equal(out.source, 'fallback', JSON.stringify(bad));
    assert.deepEqual(out.draft, fallbackDraft(TEXT, TAGS));
    assert.equal(log.lines.length, 1);
    assert.match(log.lines[0], /invalid_output/);
  }
});

test('AC-19 таймаут, 429 и грешка на доставчика -> резервна чернова; в лога е само видът и времето, без описанието', async () => {
  for (const reason of ['timeout', 'rate_limited', 'http', 'network', 'bad_json']) {
    const log = quietLog();
    const out = await createDraftService(db, { model: fakeModel(new ModelError(reason)), log }).draft(organizer, TEXT);
    assert.equal(out.source, 'fallback');
    assert.deepEqual(out.draft, fallbackDraft(TEXT, TAGS));
    assert.equal(log.lines.length, 1);
    assert.match(log.lines[0], new RegExp(`${reason}.*\\d+ ms`));
    assert.doesNotMatch(log.lines[0], /турнир|Шахмат/i);
  }
});

test('AC-19 неочаквана грешка в клиента също дава резервна чернова (вид „error“)', async () => {
  const log = quietLog();
  const out = await createDraftService(db, { model: fakeModel(new TypeError('boom')), log }).draft(organizer, TEXT);
  assert.equal(out.source, 'fallback');
  assert.match(log.lines[0], /error/);
});

test('AC-19 по подразбиране отказът се пише в console.error', async (t) => {
  const spy = t.mock.method(console, 'error', () => {});
  await createDraftService(db, { model: fakeModel(new ModelError('timeout')) }).draft(organizer, TEXT);
  assert.equal(spy.mock.callCount(), 1);
  // без модел няма отказ и няма ред в лога
  await createDraftService(db).draft(organizer, TEXT);
  assert.equal(spy.mock.callCount(), 1);
});

test('AC-19 нищо не се записва в базата: броят събития не се променя', async () => {
  const before = await f.count(db, 'SELECT count(*) AS n FROM events');
  await createDraftService(db, { model: fakeModel({ title: 'З', summary: 'Р', tags: [] }), log: quietLog() })
    .draft(organizer, TEXT);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM events'), before);
});

test('AC-19 член, който не е организатор на нито един клуб -> 403, моделът не се вика', async () => {
  const model = fakeModel({ title: 'З', summary: 'Р', tags: [] });
  await rejectsWith(createDraftService(db, { model }).draft(member, TEXT), 'forbidden', MSG.forbidden);
  const stranger = await f.createUser(db);
  await rejectsWith(createDraftService(db, { model }).draft(stranger, TEXT), 'forbidden', MSG.forbidden);
  assert.equal(model.calls.length, 0);
});

test('AC-19 без потребител -> unauthorized', async () => {
  await rejectsWith(createDraftService(db).draft(null, TEXT), 'unauthorized', MSG.login);
});

test('AC-19 описание: не е низ, празно или над 300 знака -> validation; точно 300 знака се приема', async () => {
  const drafts = createDraftService(db, { log: quietLog() });
  for (const bad of [undefined, 42, '', '    ', 'а'.repeat(301)]) {
    await rejectsWith(drafts.draft(organizer, bad), 'validation', MSG.text);
  }
  assert.equal((await drafts.draft(organizer, 'а'.repeat(300))).source, 'fallback');
});

test('AC-19 проверката на описанието е след правата: член с празно описание получава 403', async () => {
  await rejectsWith(createDraftService(db).draft(member, ''), 'forbidden', MSG.forbidden);
});
