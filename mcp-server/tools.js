'use strict';
// Проектните MCP инструменти (Фаза C4). Всеки вика същата функция от src/services/, която вика
// и HTTP route-ът (таблицата „MCP tools“ в SPEC.md), затова важат същите правила и изречения (AC-13).
// Тук няма SQL и няма достъп до src/data/ освен връзката: правилата са само в сервизите.
//
// Потребителят е този на MCP_TOKEN: обикновен ред в sessions, намерен със същата
// authService.findSessionByToken като бисквитката sid (AC-14). Токенът се проверява при всяко
// извикване, затова изтекла или изтрита сесия спира да работи веднага.

const { createAuthService } = require('../src/services/authService');
const { createEventService } = require('../src/services/eventService');
const { createRegistrationService } = require('../src/services/registrationService');
const { createDraftService } = require('../src/services/draftService');
const { isServiceError } = require('../src/services/errors');
const { MAX_ID } = require('../src/services/validate');

// Грешка, която инструментът връща като result с isError: true (а не като протоколна грешка).
class ToolError extends Error {}

const INVALID_TOKEN = 'Невалиден MCP токен.';
const NO_DATABASE = 'Липсва DATABASE_URL. Сложи го в .env: MCP сървърът работи със същата база като приложението.';
const DEFAULT_LIMIT = 10;

const definitions = [
  {
    name: 'upcoming_events',
    description:
      'Lists upcoming club events (soonest first) with id, title, date, place, club, tags and free seats. ' +
      'Use it when the user asks what events are coming up, or before register to find an event id.',
    inputSchema: {
      type: 'object',
      properties: {
        club_id: { type: 'integer', description: 'Optional: only events of this club' },
        limit: { type: 'integer', description: 'How many events to return, 1 to 50 (default 10)' },
      },
    },
  },
  {
    name: 'my_registrations',
    description:
      'Lists the upcoming events the current user is registered for, soonest first, with id, title, date and place. ' +
      'Use it when the user asks "where am I signed up?" or before cancel_registration.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'register',
    description:
      'Registers the current user for one event by its id. Fails with a readable message if the ' +
      'event is full, already started, the user is already registered or is not a club member. ' +
      'Use upcoming_events first if you do not know the id.',
    inputSchema: {
      type: 'object',
      properties: { event_id: { type: 'integer', description: 'Id of the event, from upcoming_events' } },
      required: ['event_id'],
    },
  },
  {
    name: 'cancel_registration',
    description:
      'Cancels the current user\'s registration for one event by its id and frees the seat. ' +
      'Use my_registrations first if you do not know the id.',
    inputSchema: {
      type: 'object',
      properties: { event_id: { type: 'integer', description: 'Id of the event, from my_registrations' } },
      required: ['event_id'],
    },
  },
  {
    name: 'draft_event',
    description:
      'Turns a one-sentence event description into a draft with title, short summary and tags, ' +
      'using the app\'s model feature (or a deterministic fallback). Nothing is saved: an organizer must ' +
      'review and create the event in the app. Only organizers of a club may call it.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'One-sentence description of the event, up to 300 characters' },
      },
      required: ['text'],
    },
  },
];

const PROJECT_TOOL_NAMES = definitions.map((d) => d.name);

// Първа линия: id с грешен тип не стига до базата. Границата е същата като в сервизите (integer).
function requireId(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_ID) {
    throw new ToolError(`Полето ${name} трябва да е цяло число от 1 до ${MAX_ID}.`);
  }
  return value;
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('bg-BG', {
    timeZone: 'Europe/Sofia', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// free_seats идва готово от сервиза (SQL в src/data/events.js); тук само се показва.
function formatEvent(e) {
  const parts = [`#${e.id} ${e.title}`, formatDate(e.starts_at), e.place, `клуб: ${e.club_name}`];
  if (e.tags.length) parts.push(`тагове: ${e.tags.join(', ')}`);
  parts.push(`свободни места: ${e.free_seats} от ${e.capacity}`);
  if (e.is_registered) parts.push('записан си');
  return `- ${parts.join(' | ')}`;
}

const eventsWord = (n) => (n === 1 ? 'събитие' : 'събития');

// token: стойността на MCP_TOKEN. getDb: връща базата (лениво — вика се едва при първия
// инструмент с валиден на вид токен). model: клиентът за модела или null.
function createProjectTools({ token, getDb, model = null, log = console.error }) {
  const secret = typeof token === 'string' ? token.trim() : '';
  let services;
  const svc = () => {
    if (!services) {
      const db = getDb();
      services = {
        auth: createAuthService(db),
        events: createEventService(db),
        registrations: createRegistrationService(db),
        drafts: createDraftService(db, { model, log }),
      };
    }
    return services;
  };

  // Същата функция като за бисквитката sid. Без токен базата не се отваря изобщо.
  async function currentUser() {
    if (!secret) throw new ToolError(INVALID_TOKEN);
    const user = await svc().auth.findSessionByToken(secret);
    if (!user) throw new ToolError(INVALID_TOKEN);
    return user;
  }

  const run = {
    async upcoming_events(user, args) {
      const list = await svc().events.listUpcoming(user, { clubId: args.club_id, limit: args.limit ?? DEFAULT_LIMIT });
      if (list.length === 0) return 'Няма предстоящи събития.';
      return `Предстоящи събития (${list.length}):\n${list.map(formatEvent).join('\n')}`;
    },

    async my_registrations(user) {
      const list = await svc().registrations.listMine(user);
      if (list.length === 0) return 'Не си записан за нито едно предстоящо събитие.';
      return `Записан си за ${list.length} ${eventsWord(list.length)}:\n${list.map(formatEvent).join('\n')}`;
    },

    async register(user, args) {
      const e = await svc().registrations.register(user, requireId(args.event_id, 'event_id'));
      return `Записан си за „${e.title}“ (#${e.id}). Свободни места: ${e.free_seats} от ${e.capacity}.`;
    },

    async cancel_registration(user, args) {
      const id = requireId(args.event_id, 'event_id');
      await svc().registrations.cancel(user, id);
      return `Записването ти за събитие #${id} е отменено.`;
    },

    async draft_event(user, args) {
      const { draft, source } = await svc().drafts.draft(user, args.text);
      const from = source === 'model' ? 'от модела' : '(резервна, без модела)';
      return [
        `Чернова ${from}:`,
        `Заглавие: ${draft.title}`,
        `Резюме: ${draft.summary}`,
        `Тагове: ${draft.tags.length ? draft.tags.join(', ') : 'няма'}`,
        '',
        'Нищо не е записано. Организаторът преглежда черновата и създава събитието в приложението.',
      ].join('\n');
    },
  };

  // Всеки инструмент: проверка на токена → сервиз. Отказ от сервиза (ServiceError) става ToolError
  // със същото изречение като в HTTP; всяка друга грешка остава неочаквана (server.js я логва).
  const handlers = {};
  for (const name of PROJECT_TOOL_NAMES) {
    handlers[name] = async (args = {}) => {
      try {
        return await run[name](await currentUser(), args);
      } catch (err) {
        if (isServiceError(err)) throw new ToolError(err.message);
        throw err;
      }
    };
  }

  return { definitions, handlers };
}

// От средата на процеса (npm run mcp зарежда .env). Връзката с базата се прави едва при
// първото извикване на проектен инструмент: initialize и tools/list работят и без DATABASE_URL (CI).
// Моделът — по същото правило като в приложението (src/config.js): без GEMINI_API_KEY е null.
function modelFromEnv(env, log) {
  const { readModelConfig } = require('../src/config');
  const { createGeminiClient } = require('../src/model/geminiClient');
  try {
    const config = readModelConfig(env);
    return config ? createGeminiClient(config) : null;
  } catch (err) {
    log(`[mcp] ${err.message} Черновите ще са резервни.`);
    return null;
  }
}

function projectToolsFromEnv(env = process.env, { log = console.error } = {}) {
  let db = null;
  const getDb = () => {
    if (db) return db;
    const url = (env.DATABASE_URL ?? '').trim();
    if (!url) throw new ToolError(NO_DATABASE);
    const { createPgDb } = require('../src/data/db');
    db = createPgDb(url);
    return db;
  };
  const tools = createProjectTools({ token: env.MCP_TOKEN, getDb, model: modelFromEnv(env, log), log });
  const close = async () => {
    const open = db;
    db = null;
    if (open) await open.close();
  };
  return { ...tools, close };
}

module.exports = { createProjectTools, projectToolsFromEnv, ToolError, INVALID_TOKEN, PROJECT_TOOL_NAMES };
