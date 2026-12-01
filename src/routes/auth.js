'use strict';
// /api/auth/*: чете заявката, вика authService и превежда резултата в статус и бисквитка.
// Грешките от сервиза (ServiceError) стигат до errorHandler сами: Express 5 хваща async грешки.
const express = require('express');
const { requireUser, setSessionCookie, clearSessionCookie, parseCookies } = require('../middleware/session');
const { isServiceError } = require('../services/errors');

// Вход с доставчик: state и PKCE verifier живеят 10 минути в бисквитка, видима само за
// /api/auth/google. SameSite=Lax: браузърът я праща при връщането от доставчика (GET отгоре).
const OAUTH_COOKIE = 'g_oauth';
const OAUTH_PATH = '/api/auth/google';
const OAUTH_TTL_MS = 10 * 60 * 1000;
const oauthCookieOptions = (config) => ({ httpOnly: true, sameSite: 'lax', path: OAUTH_PATH, secure: config.isProduction });

// Callback-ът връща браузъра на страница, не JSON. Грешката е кратък код, а не текст,
// за да не може чужд адрес да сложи произволно изречение на нашата страница;
// public/js/auth.js превръща кода в изречение. Кодове: denied, state, failed, google,
// unverified, conflict, unconfigured. Адресите са решение на автора от Фаза D (2026-12-01).
const AFTER_SIGN_IN = '/events.html';
const authErrorUrl = (code) => `/login.html?auth_error=${code}`;
const AUTH_ERROR_BY_KIND = { forbidden: 'unverified', conflict: 'conflict' };
const one = (value) => (typeof value === 'string' && value !== '' ? value : null);

function createAuthRouter({ auth, config, google }) {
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

  // Без GOOGLE_CLIENT_ID/SECRET приложението работи само с локален вход. Бутонът „Вход с Google“
  // е обикновен линк, затова отказът е пренасочване към входа, а не JSON, който браузърът би показал суров.
  router.use('/google', (req, res, next) => {
    if (!google) return res.redirect(302, authErrorUrl('unconfigured'));
    next();
  });

  router.get('/google', (req, res) => {
    const { url, state, verifier } = google.newAuthRequest();
    res.cookie(OAUTH_COOKIE, `${state}.${verifier}`, { ...oauthCookieOptions(config), maxAge: OAUTH_TTL_MS });
    res.redirect(302, url);
  });

  router.get('/google/callback', async (req, res) => {
    const [state, verifier] = (parseCookies(req.headers.cookie)[OAUTH_COOKIE] ?? '').split('.');
    res.clearCookie(OAUTH_COOKIE, oauthCookieOptions(config)); // state е за еднократна употреба
    const fail = (code) => res.redirect(302, authErrorUrl(code));

    // state от бисквитката срещу state в адреса: callback, който не сме започнали ние, се отказва.
    if (!state || !verifier || one(req.query.state) !== state) return fail('state');
    if (req.query.error !== undefined) return fail('denied');
    const code = one(req.query.code);
    if (!code) return fail('failed');

    let profile;
    try {
      profile = await google.exchangeCode({ code, codeVerifier: verifier });
    } catch (err) {
      console.error(`Вход с Google: ${err.message}`); // само съобщението: без код, токен или тайна
      return fail('google');
    }

    let session;
    try {
      session = await auth.signInWithGoogle(profile);
    } catch (err) {
      if (!isServiceError(err)) throw err; // авария на базата е 500, не „грешен вход“
      return fail(AUTH_ERROR_BY_KIND[err.kind] ?? 'failed');
    }
    setSessionCookie(res, config, session);
    res.redirect(302, AFTER_SIGN_IN);
  });

  return router;
}

module.exports = { createAuthRouter };
