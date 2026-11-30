'use strict';
// Изискване 29: покритието се мери с една команда и пада под прага.
// Тестът пази праговете от тихо сваляне (AGENTS.md: „Never lower a coverage threshold“).
const test = require('node:test');
const assert = require('node:assert/strict');
const { scripts } = require('../package.json');

test('npm run coverage пуска и двата гейта', () => {
  assert.equal(scripts.coverage, 'npm run coverage:services && npm run coverage:all');
});

test('coverage:services: 100% редове, функции и разклонения само за src/services/**', () => {
  const s = scripts['coverage:services'];
  assert.ok(s, 'липсва скрипт coverage:services');
  assert.match(s, /--experimental-test-coverage/);
  assert.match(s, /--test-coverage-include='src\/services\/\*\*'/);
  assert.match(s, /--test-coverage-lines=100(\s|$)/);
  assert.match(s, /--test-coverage-functions=100(\s|$)/);
  assert.match(s, /--test-coverage-branches=100(\s|$)/);
});

test('coverage:all: поне 80% редове и разклонения за src/**', () => {
  const s = scripts['coverage:all'];
  assert.ok(s, 'липсва скрипт coverage:all');
  assert.match(s, /--experimental-test-coverage/);
  assert.match(s, /--test-coverage-include='src\/\*\*'/);
  const lines = Number(s.match(/--test-coverage-lines=(\d+)/)?.[1]);
  const branches = Number(s.match(/--test-coverage-branches=(\d+)/)?.[1]);
  assert.ok(lines >= 80, `редове: ${lines}`);
  assert.ok(branches >= 80, `разклонения: ${branches}`);
});

test('гейтовете пускат същите тестове като npm test', () => {
  for (const name of ['coverage:services', 'coverage:all']) {
    assert.ok(scripts[name].endsWith('"test/**/*.test.js"'), name);
  }
});
