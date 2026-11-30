'use strict';
// Сесията в HTTP: бисквитката sid, закачане на req.user и отказ 401.
// 403 не е тук: правата се проверяват в сервизите (изискване 10).

const COOKIE = 'sid';

// Собствен парсер вместо пакета cookie-parser, за да няма нова зависимост.
// Object.create(null): имена като __proto__ не пипат прототипа.
function parseCookies(header) {
  const out = Object.create(null);
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (!name || Object.hasOwn(out, name)) continue; // при повторено име важи първото
    try {
      out[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      // повредено %-кодиране: пропускаме само тази бисквитка
    }
  }
  return out;
}

// HttpOnly: JS в страницата не я чете. SameSite=Lax: не се праща при POST от чужд сайт.
// Secure само в продукция, защото локално е http://localhost.
const cookieOptions = (config) => ({ httpOnly: true, sameSite: 'lax', path: '/', secure: config.isProduction });

function setSessionCookie(res, config, { token, expiresAt }) {
  res.cookie(COOKIE, token, { ...cookieOptions(config), expires: expiresAt });
}

function clearSessionCookie(res, config) {
  res.clearCookie(COOKIE, cookieOptions(config));
}

// Закача req.user (или null) и req.sessionToken за всяка заявка под /api.
function loadUser(auth) {
  return async (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[COOKIE] ?? null;
    req.sessionToken = token;
    req.user = await auth.findSessionByToken(token);
    next();
  };
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Влез в профила си.' });
  next();
}

module.exports = { parseCookies, setSessionCookie, clearSessionCookie, loadUser, requireUser };
