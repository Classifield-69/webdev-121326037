'use strict';
// Чете и проверява средата на едно място. Не чете .env (това прави `node --env-file-if-exists`)
// и не печата нищо: server.js решава какво да покаже. Стойности никога не влизат в съобщенията.

class ConfigError extends Error {
  constructor(problems) {
    super(`Невалидна конфигурация:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const DEFAULT_PORT = 3000;

function loadConfig(env = process.env) {
  const problems = [];

  const databaseUrl = (env.DATABASE_URL ?? '').trim();
  if (!databaseUrl) {
    problems.push('Липсва DATABASE_URL. Сложи го в .env (локално) или в настройките на хостинга.');
  } else if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    problems.push('DATABASE_URL трябва да започва с postgres:// или postgresql://.');
  }

  const rawPort = (env.PORT ?? '').trim();
  let port = DEFAULT_PORT;
  if (rawPort !== '') {
    port = Number(rawPort);
    if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) {
      problems.push('PORT трябва да е цяло число от 1 до 65535.');
    }
  }

  const isProduction = env.NODE_ENV === 'production';
  const publicBaseUrl = readPublicBaseUrl(env, isProduction, problems);
  const google = readGoogle(env, publicBaseUrl, problems);

  if (problems.length) throw new ConfigError(problems);
  return Object.freeze({ databaseUrl, port, isProduction, publicBaseUrl, google });
}

// Публичният адрес на приложението, без „/“ в края. От него се строи redirect URI за Google,
// затова не се гадае от заглавките на заявката. Незадължителен, освен ако има Google.
function readPublicBaseUrl(env, isProduction, problems) {
  const raw = (env.PUBLIC_BASE_URL ?? '').trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    url = null;
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash) {
    problems.push('PUBLIC_BASE_URL трябва да е http(s) адрес само с хост, например https://app.onrender.com.');
    return null;
  }
  if (isProduction && url.protocol !== 'https:') {
    problems.push('PUBLIC_BASE_URL трябва да е https в продукция.');
    return null;
  }
  return url.origin;
}

// Google е незадължителен: без двата ключа приложението работи само с локален вход.
// Наполовина зададена настройка е грешка, за да се види при старта, а не при първия вход.
function readGoogle(env, publicBaseUrl, problems) {
  const clientId = (env.GOOGLE_CLIENT_ID ?? '').trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? '').trim();
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    problems.push('GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET се задават заедно (или нито един).');
    return null;
  }
  if (!publicBaseUrl) {
    problems.push('Входът с Google изисква PUBLIC_BASE_URL: от него се строи адресът за връщане.');
    return null;
  }
  return Object.freeze({ clientId, clientSecret });
}

module.exports = { loadConfig, ConfigError };
