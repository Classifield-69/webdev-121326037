'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');

const entry = path.join(__dirname, '..', 'src', 'server.js');

// Чиста среда: без .env и без DATABASE_URL от терминала.
function start(env) {
  const child = spawn(process.execPath, [entry], { env: { PATH: process.env.PATH, ...env } });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  return { child, out: () => out, err: () => err };
}

async function freePort() {
  const s = net.createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

test('сървър без DATABASE_URL спира с код 1 и назовава променливата', async () => {
  const p = start({});
  const [code] = await once(p.child, 'exit');
  assert.equal(code, 1);
  assert.match(p.err(), /DATABASE_URL/);
});

test('сървър с грешен DATABASE_URL спира, без да показва стойността му', async () => {
  const p = start({ DATABASE_URL: 'mysql://u:secret-pw@host/db' });
  const [code] = await once(p.child, 'exit');
  assert.equal(code, 1);
  assert.ok(!p.err().includes('secret-pw') && !p.out().includes('secret-pw'));
});

test('сървър с валидна конфигурация слуша, отговаря на /health и спира чисто при SIGTERM', async () => {
  const port = await freePort();
  // Адресът не води до база: Фаза 1 не се свързва при старт, затова това е достатъчно.
  const p = start({ DATABASE_URL: 'postgres://u:p@127.0.0.1:1/db', PORT: String(port) });
  while (!p.out().includes('Слуша на')) {
    assert.equal(p.child.exitCode, null, `сървърът спря: ${p.err()}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.match(p.out(), new RegExp(`http://localhost:${port}`));
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
  p.child.kill('SIGTERM');
  const [code] = await once(p.child, 'exit');
  assert.equal(code, 0);
});
