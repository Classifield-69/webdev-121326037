'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, ConfigError } = require('../src/config');

const URL = 'postgres://u:secret-pw@host/db';

test('config: DATABASE_URL и PORT се четат от подадената среда', () => {
  const c = loadConfig({ DATABASE_URL: URL, PORT: '8080' });
  assert.equal(c.databaseUrl, URL);
  assert.equal(c.port, 8080);
  assert.equal(c.isProduction, false);
});

test('config: postgresql:// също е приет адрес', () => {
  assert.equal(loadConfig({ DATABASE_URL: 'postgresql://h/db' }).databaseUrl, 'postgresql://h/db');
});

test('config: без PORT (или с празен PORT) портът е 3000', () => {
  assert.equal(loadConfig({ DATABASE_URL: URL }).port, 3000);
  assert.equal(loadConfig({ DATABASE_URL: URL, PORT: '' }).port, 3000);
});

test('config: NODE_ENV=production включва isProduction', () => {
  assert.equal(loadConfig({ DATABASE_URL: URL, NODE_ENV: 'production' }).isProduction, true);
});

test('config: върнатият обект е замразен', () => {
  assert.ok(Object.isFrozen(loadConfig({ DATABASE_URL: URL })));
});

test('config: без аргумент чете process.env', (t) => {
  const saved = process.env.DATABASE_URL;
  t.after(() => { if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved; });
  process.env.DATABASE_URL = URL;
  assert.equal(loadConfig().databaseUrl, URL);
});

test('config: липсващ или празен DATABASE_URL спира с ConfigError, който го назовава', () => {
  for (const env of [{}, { DATABASE_URL: '' }, { DATABASE_URL: '   ' }]) {
    assert.throws(() => loadConfig(env), (err) => err instanceof ConfigError && /DATABASE_URL/.test(err.message));
  }
});

test('config: DATABASE_URL, който не е postgres адрес, се отказва, без стойността да попада в съобщението', () => {
  assert.throws(
    () => loadConfig({ DATABASE_URL: 'mysql://u:secret-pw@host/db' }),
    (err) => err instanceof ConfigError && /DATABASE_URL/.test(err.message) && !err.message.includes('secret-pw'),
  );
});

test('config: PORT, който не е цяло число от 1 до 65535, се отказва', () => {
  for (const PORT of ['abc', '0', '-1', '80.5', '70000', '3000abc']) {
    assert.throws(() => loadConfig({ DATABASE_URL: URL, PORT }), (err) => err instanceof ConfigError && /PORT/.test(err.message), PORT);
  }
});

test('config: всички проблеми се съобщават наведнъж', () => {
  assert.throws(() => loadConfig({ PORT: 'abc' }), (err) => {
    assert.equal(err.problems.length, 2);
    assert.match(err.message, /DATABASE_URL/);
    assert.match(err.message, /PORT/);
    return true;
  });
});
