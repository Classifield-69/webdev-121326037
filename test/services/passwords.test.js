'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { hashPassword, verifyPassword } = require('../../src/services/passwords');

test('hashPassword -> scrypt$32768$8$1$<сол>$<хеш> със сол от 16 байта и ключ от 64 байта', async () => {
  const stored = await hashPassword('дълга-парола-123');
  const m = /^scrypt\$32768\$8\$1\$([A-Za-z0-9+/]+=*)\$([A-Za-z0-9+/]+=*)$/.exec(stored);
  assert.ok(m, stored);
  assert.equal(Buffer.from(m[1], 'base64').length, 16);
  assert.equal(Buffer.from(m[2], 'base64').length, 64);
  assert.ok(!stored.includes('дълга-парола-123'));
});

test('една и съща парола два пъти -> различна сол и различен хеш', async () => {
  const a = await hashPassword('една-и-съща-1');
  const b = await hashPassword('една-и-съща-1');
  assert.notEqual(a, b);
  assert.notEqual(a.split('$')[4], b.split('$')[4]);
});

test('verifyPassword: вярна парола -> true, грешна -> false', async () => {
  const stored = await hashPassword('вярна-парола-1');
  assert.equal(await verifyPassword('вярна-парола-1', stored), true);
  assert.equal(await verifyPassword('вярна-парола-2', stored), false);
});

test('verifyPassword чете параметрите от записа: стар хеш с N=2^14 още се проверява', async () => {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync('стара-парола-1', salt, 64, { N: 2 ** 14, r: 8, p: 1 });
  const stored = `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
  assert.equal(await verifyPassword('стара-парола-1', stored), true);
  assert.equal(await verifyPassword('друга-парола-1', stored), false);
});

test('повреден или чужд запис -> false, без изключение', async () => {
  const salt = crypto.randomBytes(16).toString('base64');
  const key = crypto.randomBytes(64).toString('base64');
  const broken = [
    null,
    undefined,
    '',
    'plain-text-password',
    `bcrypt$16384$8$1$${salt}$${key}`,
    `scrypt$16384$8$1$${salt}`,
    // Ключ с грешна дължина: празен ключ иначе би „съвпаднал“ с всяка парола.
    `scrypt$16384$8$1$${salt}$A`,
    `scrypt$16384$8$1$${salt}$${crypto.randomBytes(32).toString('base64')}`,
    // N, което не е степен на 2: scrypt отказва, а проверката връща false.
    `scrypt$3$8$1$${salt}$${key}`,
  ];
  for (const stored of broken) assert.equal(await verifyPassword('коя-да-е-парола', stored), false, String(stored));
});

test('verifyPassword с парола, която не е текст -> false', async () => {
  const stored = await hashPassword('вярна-парола-1');
  assert.equal(await verifyPassword(undefined, stored), false);
  assert.equal(await verifyPassword(1234567890, stored), false);
});
