'use strict';
// Тагове: затвореният списък от seed, за отметките във формата за събитие.
// Същият списък ползват eventService (проверка при запис) и draftService (за модела).
const tags = require('../data/tags');
const { requireUser } = require('./validate');

function createTagService(db) {
  async function list(user) {
    requireUser(user);
    return tags.listNames(db);
  }

  return { list };
}

module.exports = { createTagService };
