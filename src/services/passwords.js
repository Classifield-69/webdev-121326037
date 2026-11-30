'use strict';
// Хеширане на пароли със scrypt от node:crypto (SPEC, Auth). Решение на автора, 2026-11-30:
// N=2^15, r=8, p=1, сол 16 байта, ключ 64 байта. Около 32 MiB памет на хеш:
// по-силно от подразбиращото се N=2^14, а 2^17 (OWASP) иска 128 MiB на вход при 512 MB в Render Free.
// Параметрите се пазят в записа, затова по-късно вдигане на N не чупи старите пароли.
const crypto = require('node:crypto');
const { promisify } = require('node:util');

// Асинхронният scrypt не блокира сървъра, докато смята.
const scrypt = promisify(crypto.scrypt);

const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_BYTES = 64;
const SALT_BYTES = 16;
// 128 * N * r = 32 MiB е точно подразбиращият се таван на Node и той отказва; затова 64 MiB.
const MAXMEM = 64 * 1024 * 1024;

const FORMAT = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/]+=*)\$([A-Za-z0-9+/]+=*)$/;

async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEY_BYTES, { N, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  const m = typeof stored === 'string' ? FORMAT.exec(stored) : null;
  if (!m || typeof password !== 'string') return false;
  const expected = Buffer.from(m[5], 'base64');
  // Без тази проверка повреден запис с празен ключ би „съвпаднал“ с всяка парола.
  if (expected.length !== KEY_BYTES) return false;
  let key;
  try {
    key = await scrypt(password, Buffer.from(m[4], 'base64'), KEY_BYTES, {
      N: Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: MAXMEM,
    });
  } catch {
    return false; // невалидни параметри в записа (напр. N не е степен на 2)
  }
  return crypto.timingSafeEqual(key, expected);
}

module.exports = { hashPassword, verifyPassword };
