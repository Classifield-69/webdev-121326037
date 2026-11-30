'use strict';
// /api/auth/*: чете заявката, вика authService и превежда резултата в статус и бисквитка.
// Грешките от сервиза (ServiceError) стигат до errorHandler сами: Express 5 хваща async грешки.
const express = require('express');
const { requireUser, setSessionCookie, clearSessionCookie } = require('../middleware/session');

function createAuthRouter({ auth, config }) {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    const session = await auth.register(req.body);
    setSessionCookie(res, config, session);
    res.status(201).json({ user: session.user });
  });

  router.post('/login', async (req, res) => {
    const session = await auth.login(req.body);
    setSessionCookie(res, config, session);
    res.json({ user: session.user });
  });

  // AC-4: трие реда в sessions, не само бисквитката. Без сесия резултатът е същият: 204.
  router.post('/logout', async (req, res) => {
    await auth.logout(req.sessionToken);
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  router.get('/me', requireUser, (req, res) => res.json({ user: req.user }));

  return router;
}

module.exports = { createAuthRouter };
