'use strict';
// POST/PUT/PATCH под /api приемат само JSON. Форма от чужд сайт не може да изпрати
// Content-Type: application/json без CORS preflight, а той не минава. Заедно със
// SameSite=Lax това е защитата от CSRF (решение на автора, 2026-11-30).
// Гледаме заглавката, а не req.is(): при празно тяло req.is() връща null.

const WRITES = new Set(['POST', 'PUT', 'PATCH']);

function requireJson(req, res, next) {
  if (WRITES.has(req.method) && !/^application\/json\b/i.test(req.get('content-type') ?? '')) {
    return res.status(415).json({ error: 'Заявката трябва да е JSON (Content-Type: application/json).' });
  }
  next();
}

module.exports = { requireJson };
