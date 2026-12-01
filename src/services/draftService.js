'use strict';
// Чернова на събитие от едно изречение (SPEC: The model feature, AC-19). Нищо не записва.
// Единственото място, което вика модела. Отговорът му не се вярва: таговете се проверяват
// срещу tags, заглавието и резюмето се режат до лимитите на формата, а при всеки отказ
// (няма ключ, таймаут, 429, грешка, невалиден JSON или форма) идва резервната чернова.
const memberships = require('../data/memberships');
const tags = require('../data/tags');
const { validation, forbidden } = require('./errors');
const { requireUser } = require('./validate');
const { fallbackDraft, clip, TITLE_MAX, SUMMARY_MAX, TAGS_MAX } = require('./draftFallback');

const TEXT_MAX = 300;

const MSG = {
  text: `Опиши събитието с едно изречение до ${TEXT_MAX} знака.`,
  forbidden: 'Само организатор на клуб може да прави чернови.',
};

const nonEmpty = (value) => typeof value === 'string' && value.trim() !== '';

// null, ако формата е грешна; иначе черновата в лимитите и само с познати тагове.
function checkOutput(out, allowed) {
  if (out === null || typeof out !== 'object' || Array.isArray(out)) return null;
  if (!nonEmpty(out.title)) return null;
  if (!nonEmpty(out.summary)) return null;
  const known = new Set(allowed);
  const picked = [];
  for (const t of Array.isArray(out.tags) ? out.tags : []) {
    const name = typeof t === 'string' ? t.trim().toLowerCase() : '';
    if (known.has(name) && !picked.includes(name)) picked.push(name);
  }
  return {
    title: clip(out.title.trim(), TITLE_MAX),
    summary: clip(out.summary.trim(), SUMMARY_MAX),
    tags: picked.slice(0, TAGS_MAX),
  };
}

// model: { draft({ text, tags }) } от src/model/geminiClient.js или фалшив в тестовете; null = без модел.
// log: само видът на отказа и времето — описанието е лични данни и не влиза в лога.
function createDraftService(db, { model = null, log = console.error } = {}) {
  async function draft(user, rawText) {
    requireUser(user);
    // Правата преди полетата, както в eventService.
    if (!(await memberships.isOrganizerOfAny(db, user.id))) throw forbidden(MSG.forbidden);
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (text === '') throw validation(MSG.text);
    if (text.length > TEXT_MAX) throw validation(MSG.text);

    const allowed = await tags.listNames(db);
    const fallback = () => ({ draft: fallbackDraft(text, allowed), source: 'fallback' });
    if (!model) return fallback();

    const started = Date.now();
    let reason;
    try {
      const checked = checkOutput(await model.draft({ text, tags: allowed }), allowed);
      if (checked) return { draft: checked, source: 'model' };
      reason = 'invalid_output';
    } catch (err) {
      reason = err.reason ?? 'error';
    }
    log(`[draft] резервна чернова: ${reason}, ${Date.now() - started} ms`);
    return fallback();
  }

  return { draft };
}

module.exports = { createDraftService };
