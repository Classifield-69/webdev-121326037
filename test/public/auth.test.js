'use strict';
// public/js/auth.js: логиката на login.html без DOM.
const test = require('node:test');
const { before } = test;
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let auth;
before(async () => {
  auth = await import(pathToFileURL(path.join(__dirname, '..', '..', 'public', 'js', 'auth.js')).href);
});

const ORIGIN = 'https://webdev-121326037.onrender.com';

test('safeNext приема само път от същия сайт; иначе /events.html (без open redirect)', () => {
  assert.equal(auth.safeNext('/my.html', ORIGIN), '/my.html');
  assert.equal(auth.safeNext('/events.html?club_id=2', ORIGIN), '/events.html?club_id=2');
  for (const bad of [null, '', 'events.html', '//evil.example', '/\\evil.example', '/\t/evil.example',
    'https://evil.example/', 'javascript:alert(1)', '/ /evil', '/login.html', '/login.html?next=/x', '/api/auth/logout']) {
    assert.equal(auth.safeNext(bad, ORIGIN), '/events.html', String(bad));
  }
});

test('authErrorMessage: всеки код от callback-а става изречение; непознат код — нищо', () => {
  for (const code of ['denied', 'state', 'failed', 'google', 'unverified', 'conflict', 'unconfigured']) {
    const text = auth.authErrorMessage(code);
    assert.ok(typeof text === 'string' && text.endsWith('.') && !text.includes(code), code);
  }
  assert.equal(auth.authErrorMessage('<script>'), null);
  assert.equal(auth.authErrorMessage(null), null);
});

test('AC-17 validateLogin: празни полета -> изречение до всяко поле, в реда на формата', () => {
  assert.deepEqual(auth.validateLogin({ email: ' ', password: '' }), [
    { field: 'email', message: 'Въведи имейл.' },
    { field: 'password', message: 'Въведи парола.' },
  ]);
  assert.deepEqual(auth.validateLogin({ email: 'a@b.bg', password: 'x' }), []);
});

test('AC-17 validateRegister повтаря правилата на сървъра (име 1–100, имейл, парола 10–200)', () => {
  assert.deepEqual(auth.validateRegister({ display_name: '', email: 'без-маймунка', password: '123456789' }).map((e) => e.field),
    ['display_name', 'email', 'password']);
  assert.equal(auth.validateRegister({ display_name: 'Ана', email: 'a@b.bg', password: '123456789' })[0].message,
    'Паролата трябва да е поне 10 знака.');
  assert.equal(auth.validateRegister({ display_name: 'Ана', email: 'a@b.bg', password: 'x'.repeat(201) })[0].field, 'password');
  assert.equal(auth.validateRegister({ display_name: 'x'.repeat(101), email: 'a@b.bg', password: '1234567890' })[0].field, 'display_name');
  assert.deepEqual(auth.validateRegister({ display_name: 'Ана', email: 'a@b.bg', password: '1234567890' }), []);
});

test('AC-17 fieldForAuth: отказ от сървъра отива до своето поле; „Грешен имейл или парола“ — към формата', () => {
  assert.equal(auth.fieldForAuth('Този имейл вече има акаунт. Влез с парола или с Google.'), 'email'); // AC-3
  assert.equal(auth.fieldForAuth('Въведи валиден имейл адрес.'), 'email');
  assert.equal(auth.fieldForAuth('Паролата трябва да е поне 10 знака.'), 'password');
  assert.equal(auth.fieldForAuth('Името трябва да е от 1 до 100 знака.'), 'display_name');
  assert.equal(auth.fieldForAuth('Грешен имейл или парола.'), null);
});
