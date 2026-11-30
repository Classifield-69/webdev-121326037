'use strict';
const path = require('node:path');
const express = require('express');
const { notFound, errorHandler } = require('./middleware/errors');

// Сглобява приложението, без да слуша порт: server.js слуша, тестовете ползват порт 0.
// config и db се подават отсега, за да не се сменя сигнатурата, когато Фаза 3 добави маршрути.
function createApp({ config, db }) { // eslint-disable-line no-unused-vars
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Жив ли е процесът. Нарочно без база: Render и checks/ex4.mjs питат тук.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  // Фаза 3 закача маршрутите под /api тук, преди notFound.
  app.use('/api', notFound);

  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
