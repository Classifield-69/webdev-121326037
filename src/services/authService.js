'use strict';
// Локален вход и вход с Google: регистрация, вход, изход и намиране на потребителя по сесиен токен.
// Не знае за HTTP или бисквитки: връща токена, а route-ът решава къде да го сложи.
// findSessionByToken е същата функция, която ще ползва MCP сървърът за MCP_TOKEN (Фаза C).
const crypto = require('node:crypto');
const passwords = require('./passwords');
const users = require('../data/users');
const sessions = require('../data/sessions');
const identities = require('../data/identities');
const { validation, unauthorized, forbidden, conflict } = require('./errors');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 дни, без удължаване при активност
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 200; // огромна парола е евтин начин да се натовари scrypt
const EMAIL_MAX = 254;
const NAME_MAX = 100;
const GOOGLE_SUB_MAX = 255; // Google: sub е най-много 255 знака ASCII

const MSG = {
  email: 'Въведи валиден имейл адрес.',
  passwordShort: `Паролата трябва да е поне ${PASSWORD_MIN} знака.`,
  passwordLong: `Паролата може да е най-много ${PASSWORD_MAX} знака.`,
  name: `Името трябва да е от 1 до ${NAME_MAX} знака.`,
  taken: 'Този имейл вече има акаунт. Влез с парола или с Google.', // AC-3
  badLogin: 'Грешен имейл или парола.',
  missing: 'Въведи имейл и парола.',
  googleUnverified: 'Google не потвърди този имейл, затова не може да се влезе с него. Влез с имейл и парола.',
  googleOther: 'Този имейл вече е свързан с друг Google акаунт.',
  googleProfile: 'Google не върна валиден профил.',
};

const GOOGLE = 'google';

// SHA-256, не HMAC (решение на автора, 2026-11-30): токенът е 256 случайни бита,
// затова хешът не може да се налучка и без тайна, а SESSION_SECRET не е нужен никъде.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const normalizeEmail = (email) => email.trim().toLowerCase();
const publicUser = (row) => ({ id: row.id, email: row.email, display_name: row.display_name });

function checkEmail(raw) {
  const email = typeof raw === 'string' ? normalizeEmail(raw) : '';
  if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+$/.test(email)) throw validation(MSG.email);
  return email;
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) throw validation(MSG.passwordShort);
  if (password.length > PASSWORD_MAX) throw validation(MSG.passwordLong);
}

function checkName(raw) {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (name.length < 1 || name.length > NAME_MAX) throw validation(MSG.name);
  return name;
}

// Профилът идва от src/auth/google.js (вече проверен ID token). Тук се проверява само формата.
function checkGoogleProfile(profile) {
  const { sub, email, emailVerified, name } = profile ?? {};
  const normalized = typeof email === 'string' ? normalizeEmail(email) : '';
  if (typeof sub !== 'string' || sub === '' || normalized.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+$/.test(normalized)) {
    throw validation(MSG.googleProfile);
  }
  if (sub.length > GOOGLE_SUB_MAX) {
    throw validation(MSG.googleProfile);
  }
  // Името от Google не е задължително; без него — частта от имейла преди @.
  const trimmed = typeof name === 'string' ? name.trim().slice(0, NAME_MAX) : '';
  const displayName = trimmed || normalized.split('@')[0].slice(0, NAME_MAX);
  return { sub, email: normalized, verified: emailVerified === true, displayName };
}

function createAuthService(db, { now = () => new Date() } = {}) {
  // Хеш, срещу който се проверява, когато имейлът няма парола: така отговорът
  // отнема същото време и не издава кои имейли съществуват. Смята се веднъж.
  let dummyHash;
  const getDummyHash = () => (dummyHash ??= passwords.hashPassword(crypto.randomBytes(16).toString('hex')));

  async function startSession(q, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(now().getTime() + SESSION_TTL_MS);
    await sessions.insert(q, { userId, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  async function register(input) {
    const { email: rawEmail, password, display_name: rawName } = input ?? {};
    const email = checkEmail(rawEmail);
    checkPassword(password);
    const displayName = checkName(rawName);

    if (await users.findByEmail(db, email)) throw conflict(MSG.taken);
    const passwordHash = await passwords.hashPassword(password);
    try {
      return await db.tx(async (q) => {
        const user = await users.insert(q, { email, passwordHash, displayName });
        return { user: publicUser(user), ...(await startSession(q, user.id)) };
      });
    } catch (err) {
      // Две едновременни регистрации минават проверката горе; втората удря UNIQUE(email).
      if (err.code === '23505') throw conflict(MSG.taken);
      throw err;
    }
  }

  async function login(input) {
    const { email, password } = input ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') throw validation(MSG.missing);
    if (password.length > PASSWORD_MAX) throw unauthorized(MSG.badLogin);

    const user = await users.findByEmail(db, normalizeEmail(email));
    const stored = user?.password_hash ?? await getDummyHash();
    const ok = await passwords.verifyPassword(password, stored);
    // !user е нужно: някой може да познае паролата на фалшивия хеш.
    if (!user || !user.password_hash || !ok) throw unauthorized(MSG.badLogin);
    return { user: publicUser(user), ...(await startSession(db, user.id)) };
  }

  async function logout(token) {
    if (typeof token !== 'string' || token === '') return;
    await sessions.deleteByTokenHash(db, hashToken(token));
  }

  async function findSessionByToken(token) {
    if (typeof token !== 'string' || token === '') return null;
    const tokenHash = hashToken(token);
    const row = await sessions.findUserByTokenHash(db, tokenHash);
    if (!row) return null;
    if (new Date(row.expires_at) <= now()) {
      await sessions.deleteByTokenHash(db, tokenHash);
      return null;
    }
    return publicUser(row);
  }

  // Вход с Google по правилата в SPEC.md (Auth), AC-5:
  // 1) идентичността (google, sub) вече е свързана → вход като нейния потребител;
  // 2) иначе имейлът трябва да е потвърден от Google, или отказ без акаунт и без свързване;
  // 3) имейлът има акаунт → свързваме (освен ако той вече има друга Google идентичност);
  // 4) иначе нов потребител без парола + идентичност. 3) и 4) са в една транзакция.
  async function signInWithGoogle(profile) {
    const { sub, email, verified, displayName } = checkGoogleProfile(profile);

    const linked = await identities.findUserBySubject(db, GOOGLE, sub);
    if (linked) return { user: publicUser(linked), ...(await startSession(db, linked.id)) };
    if (!verified) throw forbidden(MSG.googleUnverified);

    try {
      return await db.tx(async (q) => {
        let user = await users.findByEmail(q, email);
        if (user && await identities.existsForUser(q, user.id, GOOGLE)) throw conflict(MSG.googleOther);
        user ??= await users.insert(q, { email, passwordHash: null, displayName });
        await identities.insert(q, { userId: user.id, provider: GOOGLE, subject: sub });
        return { user: publicUser(user), ...(await startSession(q, user.id)) };
      });
    } catch (err) {
      if (err.code !== '23505') throw err;
      // Два callback-а едновременно: другият е записал първи и транзакцията е върната.
      // Ако е свързал същия sub, влизаме като него; иначе имейлът е зает от друг акаунт.
      const winner = await identities.findUserBySubject(db, GOOGLE, sub);
      if (!winner) throw conflict(MSG.googleOther);
      return { user: publicUser(winner), ...(await startSession(db, winner.id)) };
    }
  }

  return { register, login, logout, findSessionByToken, signInWithGoogle };
}

module.exports = { createAuthService, SESSION_TTL_MS };
