'use strict';
// Единният формат на грешка за API-то: { "error": "<изречение>" }, без stack trace.
// Детайлът на неочаквана грешка отива само в лога на сървъра.

const MESSAGES = {
  'entity.parse.failed': 'Невалиден JSON в тялото на заявката.',
  'entity.too.large': 'Тялото на заявката е твърде голямо.',
};

function notFound(req, res) {
  res.status(404).json({ error: 'Няма такъв адрес.' });
}

// Express разпознава middleware за грешки по четирите параметъра, затова next остава.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) {
    console.error(err);
    return res.status(500).json({ error: 'Нещо се обърка на сървъра. Опитай отново.' });
  }
  res.status(status).json({ error: MESSAGES[err.type] ?? 'Невалидна заявка.' });
}

module.exports = { notFound, errorHandler };
