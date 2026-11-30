'use strict';
// AC-8 срещу реален Postgres с отделни връзки (pg.Pool). PGlite има една връзка и
// сериализира транзакциите, затова там тест за надпревара минава винаги и нищо не доказва.
//
// Пуска се с `npm run test:pg` (чете TEST_DATABASE_URL от .env). `npm test` не чете .env,
// затова там тестът се пропуска и CI не зависи от мрежа. Тестът пише само свои редове
// (уникални имена) и ги трие накрая.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../../src/data/db');
const { runMigrations } = require('../../src/data/migrate');
const { createRegistrationService } = require('../../src/services/registrationService');
const f = require('../helpers/fixtures');

const URL = process.env.TEST_DATABASE_URL;
const EVENTS = 10;   // 10 събития по 1 място, за всяко двама едновременни кандидати

test('AC-8 две едновременни заявки за последното място (реален Postgres, отделни връзки): точно една успява, редовете не надвишават capacity',
  { skip: URL ? false : 'няма TEST_DATABASE_URL; пусни npm run test:pg с него в .env', timeout: 120_000 },
  async () => {
    // Предпазител: тестът пише в базата, затова не тръгва срещу продукционната.
    assert.notEqual(URL, process.env.DATABASE_URL, 'TEST_DATABASE_URL съвпада с DATABASE_URL; отказвам да пиша там.');
    const { Pool } = require('pg');
    // Достатъчно връзки, за да тръгнат всички 2 × EVENTS транзакции наистина едновременно.
    const db = createDb({ pool: new Pool({ connectionString: URL, max: 2 * EVENTS }) });
    let club;
    const userIds = [];
    try {
      await runMigrations(db);
      const regs = createRegistrationService(db);
      club = await f.createClub(db);
      const organizer = await f.createUser(db);
      userIds.push(organizer.id);
      await f.addMember(db, organizer.id, club.id, 'organizer');
      const startsAt = new Date(Date.now() + f.DAY);

      const pairs = [];
      for (let i = 0; i < EVENTS; i++) {
        const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt, capacity: 1 });
        const pair = [await f.createUser(db), await f.createUser(db)];
        for (const u of pair) {
          userIds.push(u.id);
          await f.addMember(db, u.id, club.id);
        }
        pairs.push({ id, pair });
      }

      const results = await Promise.all(pairs.map(({ id, pair }) =>
        Promise.allSettled(pair.map((u) => regs.register(u, id)))));

      for (const [i, settled] of results.entries()) {
        const ok = settled.filter((r) => r.status === 'fulfilled');
        const refused = settled.filter((r) => r.status === 'rejected');
        assert.equal(ok.length, 1, `събитие ${i}: успели ${ok.length}`);
        assert.equal(refused.length, 1, `събитие ${i}`);
        assert.equal(refused[0].reason.kind, 'conflict', refused[0].reason.stack);
        assert.equal(refused[0].reason.message, 'Събитието е пълно.');
        assert.equal(ok[0].value.free_seats, 0);
        assert.equal(await f.registrationsOf(db, pairs[i].id), 1);
      }
    } finally {
      // Ред заради ON DELETE RESTRICT: events.created_by сочи users.
      if (club) {
        await db.query('DELETE FROM events WHERE club_id = $1', [club.id]);
        await db.query('DELETE FROM clubs WHERE id = $1', [club.id]);
      }
      if (userIds.length) await db.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
      await db.close();
    }
  });
