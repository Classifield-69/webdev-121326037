'use strict';
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { newTestDb } = require('../helpers/testDb');
const f = require('../helpers/fixtures');
const { createTagService } = require('../../src/services/tagService');
const { ServiceError } = require('../../src/services/errors');

let db;
let close;
let tags;
before(async () => {
  ({ db, close } = await newTestDb());
  tags = createTagService(db);
});
after(() => close());

test('list връща имената на таговете в реда от seed (по id) за вписан потребител', async () => {
  await f.createTag(db, 'шах');
  await f.createTag(db, 'бягане');
  const user = await f.createUser(db);
  const names = await tags.list(user);
  assert.ok(names.indexOf('шах') < names.indexOf('бягане'));
  assert.ok(names.every((n) => typeof n === 'string'));
});

test('list без потребител -> unauthorized', async () => {
  await assert.rejects(tags.list(null), (err) => err instanceof ServiceError && err.kind === 'unauthorized');
});
