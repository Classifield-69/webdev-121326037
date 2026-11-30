'use strict';
// Общи проверки за сервизите. Те са последната линия: MCP вика сервизите директно,
// без route-а, затова id и потребителят се проверяват тук, а не само в HTTP слоя.
const { unauthorized } = require('./errors');

// Горната граница на integer в Postgres (id-тата в миграциите са integer).
const MAX_ID = 2147483647;

const isId = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_ID;

function requireUser(user) {
  if (!user) throw unauthorized('Влез в профила си.');
}

module.exports = { MAX_ID, isId, requireUser };
