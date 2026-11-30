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

  if (problems.length) throw new ConfigError(problems);
  return Object.freeze({ databaseUrl, port, isProduction: env.NODE_ENV === 'production' });
}

module.exports = { loadConfig, ConfigError };
