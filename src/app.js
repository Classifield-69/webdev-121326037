'use strict';
const path = require('node:path');
const express = require('express');
const { notFound, errorHandler } = require('./middleware/errors');
const { requireJson } = require('./middleware/requireJson');
const { loadUser, requireUser } = require('./middleware/session');
const { createAuthService } = require('./services/authService');
const { createGoogleClient, GOOGLE_CALLBACK_PATH } = require('./auth/google');
const { createClubService } = require('./services/clubService');
const { createEventService } = require('./services/eventService');
const { createRegistrationService } = require('./services/registrationService');
const { createDraftService } = require('./services/draftService');
const { createTagService } = require('./services/tagService');
const { createGeminiClient } = require('./model/geminiClient');
const { createAuthRouter } = require('./routes/auth');
const { createClubsRouter } = require('./routes/clubs');
const { createEventsRouter } = require('./routes/events');
const { createMeRouter } = require('./routes/me');
const { createTagsRouter } = require('./routes/tags');

// Google клиентът от конфигурацията, или null, ако GOOGLE_* не са зададени.
// config.js гарантира, че с Google има и PUBLIC_BASE_URL.
const googleFromConfig = (config) => (config.google
  ? createGoogleClient({ ...config.google, redirectUri: `${config.publicBaseUrl}${GOOGLE_CALLBACK_PATH}` })
  : null);

// Клиентът за модела от конфигурацията, или null без GEMINI_API_KEY (тогава — резервна чернова).
const modelFromConfig = (config) => (config.model ? createGeminiClient(config.model) : null);

// Сглобява приложението, без да слуша порт: server.js слуша, тестовете ползват порт 0.
// Сервизите се правят тук от db; базата се пита едва при първата заявка, която я иска.
// Тестовете подават фалшиви google и model клиенти; иначе се правят от config.
function createApp({ config, db, google = googleFromConfig(config), model = modelFromConfig(config) }) {
  const auth = createAuthService(db);
  const clubs = createClubService(db);
  const events = createEventService(db);
  const registrations = createRegistrationService(db);
  const drafts = createDraftService(db, { model });
  const tags = createTagService(db);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Жив ли е процесът. Нарочно без база: Render и checks/ex4.mjs питат тук.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  app.use('/api', requireJson);
  app.use('/api', loadUser(auth));
  app.use('/api/auth', createAuthRouter({ auth, config, google }));
  // requireUser дава само 401; 403 идва от сервизите (изискване 10).
  app.use('/api/clubs', requireUser, createClubsRouter({ clubs }));
  app.use('/api/events', requireUser, createEventsRouter({ events, registrations, drafts }));
  app.use('/api/me', requireUser, createMeRouter({ registrations }));
  app.use('/api/tags', requireUser, createTagsRouter({ tags }));
  app.use('/api', notFound);

  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
