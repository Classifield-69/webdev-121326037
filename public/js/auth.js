// Логиката на login.html без DOM (тества се в Node): накъде след вход, кодовете от Google,
// проверката на полетата преди заявката и кое поле е виновно за отказ от сървъра.

const DEFAULT_NEXT = '/events.html';
const EMAIL = /^[^\s@]+@[^\s@]+$/;

// След вход — само към страница от нашия сайт (иначе ?next= е open redirect към чужд адрес).
// Отхвърля //host, /\host, интервали и табулации (браузърът ги маха), login.html (кръг) и /api.
export function safeNext(raw, origin) {
  if (typeof raw !== 'string' || !/^\/(?![/\\])[^\s\\]*$/.test(raw)) return DEFAULT_NEXT;
  let url;
  try {
    url = new URL(raw, origin);
  } catch {
    return DEFAULT_NEXT;
  }
  if (url.origin !== origin) return DEFAULT_NEXT;
  if (url.pathname === '/login.html' || url.pathname.startsWith('/api/')) return DEFAULT_NEXT;
  return url.pathname + url.search;
}

// Кодовете от src/routes/auth.js; непознат код не се показва (чужд адрес не пише по страницата ни).
const AUTH_ERRORS = {
  denied: 'Входът с Google беше отказан. Опитай пак или влез с имейл и парола.',
  state: 'Времето за вход с Google изтече или входът не е започнат от този сайт. Натисни „Вход с Google“ отново.',
  failed: 'Входът с Google не успя. Опитай пак.',
  google: 'Google върна неочакван отговор. Опитай пак след малко или влез с имейл и парола.',
  unverified: 'Google не потвърди този имейл, затова не може да се влезе с него. Влез с имейл и парола.',
  conflict: 'Този имейл вече е свързан с друг Google акаунт.',
  unconfigured: 'Входът с Google не е настроен на този сървър. Влез с имейл и парола.',
};
export const authErrorMessage = (code) => (Object.hasOwn(AUTH_ERRORS, code ?? '') ? AUTH_ERRORS[code] : null);

const str = (v) => (typeof v === 'string' ? v : '');

export function validateLogin({ email, password }) {
  const errors = [];
  if (str(email).trim() === '') errors.push({ field: 'email', message: 'Въведи имейл.' });
  if (str(password) === '') errors.push({ field: 'password', message: 'Въведи парола.' });
  return errors;
}

// Същите граници като в src/services/authService.js; сървърът проверява пак.
export function validateRegister({ display_name: name, email, password }) {
  const errors = [];
  const n = str(name).trim().length;
  if (n < 1 || n > 100) errors.push({ field: 'display_name', message: 'Името трябва да е от 1 до 100 знака.' });
  const e = str(email).trim();
  if (e.length > 254 || !EMAIL.test(e)) errors.push({ field: 'email', message: 'Въведи валиден имейл адрес.' });
  const p = str(password);
  if (p.length < 10) errors.push({ field: 'password', message: 'Паролата трябва да е поне 10 знака.' });
  else if (p.length > 200) errors.push({ field: 'password', message: 'Паролата може да е най-много 200 знака.' });
  return errors;
}

// „Грешен имейл или парола.“ нарочно не сочи поле: не казваме кое от двете е грешно.
const AUTH_FIELDS = [
  ['Този имейл', 'email'],
  ['Въведи валиден имейл', 'email'],
  ['Паролата', 'password'],
  ['Името', 'display_name'],
];
export const fieldForAuth = (message) => AUTH_FIELDS.find(([prefix]) => message.startsWith(prefix))?.[1] ?? null;
