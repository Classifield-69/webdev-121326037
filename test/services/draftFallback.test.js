'use strict';
// Детерминистичната резервна чернова (C1): без мрежа, без база, винаги един и същ резултат.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fallbackDraft, clip, TITLE_MAX, SUMMARY_MAX, TAGS_MAX } = require('../../src/services/draftFallback');

const TAGS = ['спорт', 'технологии', 'програмиране', 'наука', 'изкуство', 'фотография', 'музика',
  'игри', 'природа', 'турнир', 'лекция', 'работилница', 'доброволчество', 'кариера'];

test('AC-19 резервна чернова: заглавие от първите 6 думи, главна буква, без препинателен знак накрая', () => {
  const d = fallbackDraft('шахматен турнир за начинаещи в зала 210, петък от 18 ч.', TAGS);
  assert.equal(d.title, 'Шахматен турнир за начинаещи в зала');
  const short = fallbackDraft('вечер на настолните игри!', TAGS);
  assert.equal(short.title, 'Вечер на настолните игри');
});

test('AC-19 резервна чернова: резюмето е описанието, ако се побира в 280 знака', () => {
  const text = '  Фоторазходка из центъра на София в събота сутрин.  ';
  assert.equal(fallbackDraft(text, TAGS).summary, 'Фоторазходка из центъра на София в събота сутрин.');
});

test('AC-19 резервна чернова: дълго описание се реже до 280 знака на граница на дума с „…“', () => {
  const text = `${'дума '.repeat(59)}край`; // 299 знака
  const { summary } = fallbackDraft(text, TAGS);
  assert.ok(summary.length <= SUMMARY_MAX, `${summary.length}`);
  assert.ok(summary.endsWith('дума…'), summary.slice(-10));
  assert.doesNotMatch(summary, /\s…$/);
});

test('AC-19 резервна чернова: тагове само от списъка, по корен в началото на дума, в реда на списъка', () => {
  const d = fallbackDraft('Турнирът по програмиране с лекции и музиката на живо', TAGS);
  assert.deepEqual(d.tags, ['програмиране', 'музика', 'турнир', 'лекция']);
  for (const t of d.tags) assert.ok(TAGS.includes(t));
});

test('AC-19 резервна чернова: къс таг (4 знака) се търси целият; корен в средата на дума не се брои', () => {
  assert.deepEqual(fallbackDraft('Вечер на игрите', TAGS).tags, ['игри']);
  assert.deepEqual(fallbackDraft('Игра на думи', TAGS).tags, []); // „игра“ не започва с „игри“
  assert.deepEqual(fallbackDraft('Суперспортна среща', TAGS).tags, []);
});

test('AC-19 резервна чернова: най-много 5 тага; без съвпадения — празен списък', () => {
  const d = fallbackDraft('спорт наука изкуство музика игри природа турнир', TAGS);
  assert.equal(d.tags.length, TAGS_MAX);
  assert.deepEqual(d.tags, ['спорт', 'наука', 'изкуство', 'музика', 'игри']);
  assert.deepEqual(fallbackDraft('Среща на клуба', TAGS).tags, []);
  assert.deepEqual(fallbackDraft('Среща на клуба', []).tags, []);
});

test('AC-19 резервна чернова: главните букви в описанието не пречат на таговете', () => {
  assert.deepEqual(fallbackDraft('ДОБРОВОЛЧЕСКА акция в ПРИРОДАТА', TAGS).tags, ['природа']);
});

test('clip: къс текст остава същият; дълъг без интервал се реже твърдо; резултатът е ≤ max', () => {
  assert.equal(clip('абв', 5), 'абв');
  assert.equal(clip('абвгдежзий', 5), 'абвг…');
  assert.equal(clip('аб вгд ежз', 8), 'аб вгд…');
  assert.ok(clip('x'.repeat(500), TITLE_MAX).length <= TITLE_MAX);
});

test('AC-19 резервна чернова: една дълга дума става заглавие до 120 знака', () => {
  const d = fallbackDraft('а'.repeat(200), TAGS);
  assert.ok(d.title.length <= TITLE_MAX);
  assert.ok(d.title.startsWith('А'));
});
