'use strict';
// Покритието на Node брои само файловете, които някой тест е заредил.
// Без този тест сервиз без нито един тест е невидим и гейтът от 100% минава.
// Тук всеки файл от src/services/ се зарежда, за да влезе в отчета;
// функциите му остават непокрити, докато истински тест не ги извика.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', 'src', 'services');

test('всеки файл в src/services/ се зарежда, за да го види гейтът за покритие', () => {
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0, 'src/services/ е празна');
  for (const file of files) require(path.join(dir, file));
});
