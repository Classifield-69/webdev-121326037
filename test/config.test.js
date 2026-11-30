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

// ---- PUBLIC_BASE_URL и Google (Фаза B) ---------------------------------------

test('config: без PUBLIC_BASE_URL и GOOGLE_* приложението тръгва; publicBaseUrl и google са null', () => {
  const c = loadConfig({ DATABASE_URL: URL, PUBLIC_BASE_URL: '  ', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: ' ' });
  assert.equal(c.publicBaseUrl, null);
  assert.equal(c.google, null);
});

test('config: PUBLIC_BASE_URL се приема без наклонената черта в края', () => {
  assert.equal(loadConfig({ DATABASE_URL: URL, PUBLIC_BASE_URL: 'http://localhost:3000/' }).publicBaseUrl, 'http://localhost:3000');
  assert.equal(loadConfig({ DATABASE_URL: URL, PUBLIC_BASE_URL: 'https://x.onrender.com' }).publicBaseUrl, 'https://x.onrender.com');
});

test('config: PUBLIC_BASE_URL, който не е http(s) адрес само с хост, се отказва', () => {
  for (const PUBLIC_BASE_URL of ['localhost:3000', 'ftp://x.com', 'https://x.com/app', 'https://x.com/?a=1', 'https://x.com/#h', 'не е адрес']) {
    assert.throws(
      () => loadConfig({ DATABASE_URL: URL, PUBLIC_BASE_URL }),
      (err) => err instanceof ConfigError && /PUBLIC_BASE_URL/.test(err.message),
      PUBLIC_BASE_URL,
    );
  }
});

test('config: в продукция PUBLIC_BASE_URL трябва да е https', () => {
  assert.throws(
    () => loadConfig({ DATABASE_URL: URL, NODE_ENV: 'production', PUBLIC_BASE_URL: 'http://x.onrender.com' }),
    (err) => err instanceof ConfigError && /PUBLIC_BASE_URL/.test(err.message) && /https/.test(err.message),
  );
  assert.equal(
    loadConfig({ DATABASE_URL: URL, NODE_ENV: 'production', PUBLIC_BASE_URL: 'https://x.onrender.com' }).publicBaseUrl,
    'https://x.onrender.com',
  );
});

test('config: GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET заедно дават google (замразен)', () => {
  const c = loadConfig({
    DATABASE_URL: URL, PUBLIC_BASE_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: ' id.apps.googleusercontent.com ', GOOGLE_CLIENT_SECRET: ' s3cr3t-value ',
  });
  assert.deepEqual(c.google, { clientId: 'id.apps.googleusercontent.com', clientSecret: 's3cr3t-value' });
  assert.ok(Object.isFrozen(c.google));
});

test('config: само единият от GOOGLE_* е грешка, без стойността в съобщението', () => {
  for (const env of [{ GOOGLE_CLIENT_ID: 'only-id-value' }, { GOOGLE_CLIENT_SECRET: 'only-secret-value' }]) {
    assert.throws(
      () => loadConfig({ DATABASE_URL: URL, PUBLIC_BASE_URL: 'http://localhost:3000', ...env }),
      (err) => err instanceof ConfigError
        && /GOOGLE_CLIENT_ID/.test(err.message) && /GOOGLE_CLIENT_SECRET/.test(err.message)
        && !/only-(id|secret)-value/.test(err.message),
    );
  }
});

test('config: Google без PUBLIC_BASE_URL е грешка (redirect URI се строи от него)', () => {
  assert.throws(
    () => loadConfig({ DATABASE_URL: URL, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's3cr3t-value' }),
    (err) => err instanceof ConfigError && /PUBLIC_BASE_URL/.test(err.message) && !err.message.includes('s3cr3t-value'),
  );
});
