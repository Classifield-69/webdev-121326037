'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createDb } = require('../../src/data/db');

function fakePool({ failOn } = {}) {
  const calls = [];
  const state = { released: false, ended: false };
  const client = {
    query: async (q) => { calls.push(q); if (q === failOn) throw new Error('boom'); return { rows: [] }; },
    release: () => { state.released = true; },
  };
  const pool = Object.assign(new EventEmitter(), {
    connect: async () => client,
    query: async (q) => { calls.push(q); return { rows: [] }; },
    end: async () => { state.ended = true; },
  });
  return { pool, calls, state };
}

test('pg: tx прави BEGIN/COMMIT при успех, връща резултата и пуска връзката', async () => {
  const { pool, calls, state } = fakePool();
  const db = createDb({ pool });
  const result = await db.tx(async (t) => { await t.query('SELECT 1'); return 42; });
  assert.equal(result, 42);
  assert.deepEqual(calls, ['BEGIN', 'SELECT 1', 'COMMIT']);
  assert.ok(state.released);
});

test('pg: tx прави ROLLBACK при грешка, хвърля я нагоре и пуска връзката', async () => {
  const { pool, calls, state } = fakePool({ failOn: 'BAD' });
  const db = createDb({ pool });
  await assert.rejects(db.tx((t) => t.exec('BAD')), /boom/);
  assert.deepEqual(calls, ['BEGIN', 'BAD', 'ROLLBACK']);
  assert.ok(state.released);
});

test('pg: query, exec и close минават през pool-а', async () => {
  const { pool, calls, state } = fakePool();
  const db = createDb({ pool });
  await db.query('SELECT $1', [1]);
  await db.exec('SELECT 2');
  await db.close();
  assert.deepEqual(calls, ['SELECT $1', 'SELECT 2']);
  assert.ok(state.ended);
});

test('createDb без pool или pglite хвърля ясна грешка', () => {
  assert.throws(() => createDb({}), /pool.*pglite/);
});

// Neon затваря неактивните връзки, когато заспи. pg.Pool тогава излъчва 'error';
// без слушател това е необработена грешка и процесът в Render пада.
test('pg: грешка на неактивна връзка в пула се записва в лога и не срива процеса', () => {
  const { pool } = fakePool();
  const logged = [];
  createDb({ pool, log: (msg) => logged.push(msg) });
  assert.equal(pool.listenerCount('error'), 1);
  pool.emit('error', new Error('terminating connection due to administrator command'));
  assert.equal(logged.length, 1);
  assert.match(logged[0], /terminating connection/);
});

test('pg: без подаден log грешката на пула отива в console.error', (t) => {
  const { pool } = fakePool();
  const err = t.mock.method(console, 'error', () => {});
  createDb({ pool });
  pool.emit('error', new Error('idle client gone'));
  assert.equal(err.mock.callCount(), 1);
  assert.match(String(err.mock.calls[0].arguments[0]), /idle client gone/);
});
