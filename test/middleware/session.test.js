'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCookies } = require('../../src/middleware/session');

test('parseCookies чете двойки име=стойност от заглавката Cookie', () => {
  assert.deepEqual({ ...parseCookies('sid=abc; theme=dark') }, { sid: 'abc', theme: 'dark' });
  assert.deepEqual({ ...parseCookies('  sid = abc ;x=1') }, { sid: 'abc', x: '1' });
});

test('parseCookies декодира %XX, а повредено кодиране пропуска само тази бисквитка', () => {
  assert.deepEqual({ ...parseCookies('a=%D0%B4%D0%B0; b=%E0%A4%A') }, { a: 'да' });
});

test('parseCookies: при повторено име важи първото', () => {
  assert.deepEqual({ ...parseCookies('sid=first; sid=second') }, { sid: 'first' });
});

test('parseCookies пропуска части без име или без =, и приема липсваща заглавка', () => {
  assert.deepEqual({ ...parseCookies('=x; samo; ; y=') }, { y: '' });
  assert.deepEqual({ ...parseCookies(undefined) }, {});
  assert.deepEqual({ ...parseCookies('') }, {});
});

test('parseCookies не се обърква от имена като __proto__ и constructor', () => {
  const c = parseCookies('__proto__=x; constructor=y; sid=z');
  assert.equal(c.sid, 'z');
  assert.equal(c.constructor, 'y');
  assert.equal(Object.getPrototypeOf(c), null);
});
