// mcp-server/server.js
// MCP сървър за „Студентски клубове по интереси“ (тема „Клубни събития“).
// JSON-RPC 2.0 през stdio, по един JSON обект на ред, без SDK.
//
// Инструменти:
//   От Упражнение 1 (локални данни от lectures.json):
//     find_lecture, search_lectures
//   От проекта (викат HTTP маршрутите на приложението, следователно
//   същите service функции, с обикновен сесиен токен, никога като админ):
//     upcoming_events, my_registrations, register, cancel_registration, draft_event
//
// Настройки (environment variables, никога в repo-то):
//   APP_URL            адрес на приложението, по подразбиране http://localhost:3000
//   MCP_TOKEN          сесиен токен на ОБИКНОВЕН потребител (участник)
//   MCP_TIMEOUT_MS     таймаут на заявка към приложението, по подразбиране 8000
//
// Правило: stdout е само за JSON-RPC отговори. Всичко останало отива в stderr.

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');

// ---------------------------------------------------------------------------
// Настройки
// ---------------------------------------------------------------------------

const SERVER_INFO = { name: 'club-events', version: '0.2.0' };
// Версиите на MCP, които сървърът поддържа. Първата е най-новата.
// Частта, която ползваме (initialize, tools/list, tools/call с text и isError), е еднаква в трите.
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const APP_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
const SESSION_TOKEN = process.env.MCP_TOKEN || '';
// Само цяло положително число; всичко друго (празно, -5, "abc") → 8000 ms.
const rawTimeout = Number(process.env.MCP_TIMEOUT_MS);
const TIMEOUT_MS = Number.isInteger(rawTimeout) && rawTimeout > 0 ? rawTimeout : 8000;

// ---------------------------------------------------------------------------
// Локални данни (Упражнение 1): зареждат се веднъж при старта
// ---------------------------------------------------------------------------

// Файлът е част от repo-то. Ако липсва или е счупен, спираме веднага с ясна причина,
// вместо да работим с празен списък и да отговаряме „няма такава лекция“ за всяка.
let lectures;
try {
  lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));
  if (!Array.isArray(lectures) || lectures.length === 0) throw new Error('очаквах непразен масив');
} catch (err) {
  console.error(`[mcp] Не мога да прочета lectures.json: ${err.message}`);
  process.exit(1);
}

function topicsText(lecture) {
  return Array.isArray(lecture.topics) ? lecture.topics.join(', ') : String(lecture.topics || '');
}

// ---------------------------------------------------------------------------
// Описания на инструментите (tools/list)
// ---------------------------------------------------------------------------

const tools = [
  {
    name: 'find_lecture',
    description:
      'Finds one lecture of the course by its number and returns its title and topics. ' +
      'Use it when the user asks about a specific lecture, e.g. "what is lecture 5 about?".',
    inputSchema: {
      type: 'object',
      properties: {
        number: {
          type: 'integer',
          minimum: 1,
          maximum: lectures.length,
          description: `Lecture number, 1 to ${lectures.length}`,
        },
      },
      required: ['number'],
    },
  },
  {
    name: 'search_lectures',
    description:
      'Searches all course lectures by a word or phrase in the title or topics and returns ' +
      'the matching lecture numbers and titles. Use it when the user knows a topic ' +
      '(e.g. "MCP", "testing") but not the lecture number.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Word or phrase to look for, case-insensitive' },
      },
      required: ['query'],
    },
  },
  {
    name: 'upcoming_events',
    description:
      'Lists upcoming club events (soonest first) with id, title, date, place, club and free seats. ' +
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
      'Lists the events the current user is registered for, with id, title, date and place. ' +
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
      properties: {
        event_id: { type: 'integer', description: 'Id of the event, from upcoming_events' },
      },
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
      properties: {
        event_id: { type: 'integer', description: 'Id of the event, from my_registrations' },
      },
      required: ['event_id'],
    },
  },
  {
    name: 'draft_event',
    description:
      'Turns a one-sentence event description into a draft with title, short summary and tags, ' +
      'using the app\'s model feature. Nothing is saved: an organizer must review and create the ' +
      'event in the app. Use it when the user wants help wording a new event.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'One-sentence description of the event, up to 500 characters' },
      },
      required: ['text'],
    },
  },
];

// ---------------------------------------------------------------------------
// Помощни функции за отговорите
// ---------------------------------------------------------------------------

function textResult(id, text, isError = false) {
  return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], isError } };
}

function errorReply(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}

// Грешка, която инструментът връща като isError: true (а не протоколна грешка).
class ToolError extends Error {}

// Най-голямото число в колона integer в Postgres. По-голямо id не може да съществува.
const MAX_DB_INT = 2147483647;

function requirePositiveInt(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_DB_INT) {
    throw new ToolError(`Полето ${name} трябва да е цяло число от 1 до ${MAX_DB_INT} (получено: ${JSON.stringify(value)}).`);
  }
  return value;
}

function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || 'без дата');
  return d.toLocaleString('bg-BG', {
    timeZone: 'Europe/Sofia',
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function formatEvent(e) {
  const parts = [`#${e.id} ${e.title}`, formatDate(e.starts_at), e.place || 'без място'];
  if (e.club_name) parts.push(`клуб: ${e.club_name}`);
  if (Number.isInteger(e.capacity)) {
    const taken = Number.isInteger(e.registered_count) ? e.registered_count : 0;
    parts.push(`свободни места: ${Math.max(e.capacity - taken, 0)}/${e.capacity}`);
  }
  return '- ' + parts.join(' | ');
}

// ---------------------------------------------------------------------------
// Връзка с приложението: същите HTTP маршрути, които ползва и браузърът
// ---------------------------------------------------------------------------

async function api(method, route, body) {
  if (!SESSION_TOKEN) {
    throw new ToolError(
      'Липсва MCP_TOKEN. Влез в приложението като обикновен потребител, вземи сесиен токен ' +
      'и го задай като environment variable на MCP сървъра.'
    );
  }

  let res;
  try {
    res = await fetch(APP_URL + route, {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${SESSION_TOKEN}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? `няма отговор за ${TIMEOUT_MS} ms` : err.message;
    throw new ToolError(`Приложението на ${APP_URL} не е достъпно (${why}). Пуснато ли е?`);
  }

  let data = null;
  const raw = await res.text();
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = null; }
  }

  if (!res.ok) {
    const serverMsg = data && (data.error || data.message);
    const fallback = {
      400: 'Невалидни данни.',
      401: 'Сесията е невалидна или изтекла. Вземи нов MCP_TOKEN.',
      403: 'Нямаш права за това действие.',
      404: 'Не е намерено.',
      409: 'Действието е в конфликт с текущото състояние.',
      429: 'Твърде много заявки. Опитай по-късно.',
    }[res.status] || `Грешка от приложението (HTTP ${res.status}).`;
    throw new ToolError(typeof serverMsg === 'string' && serverMsg ? serverMsg : fallback);
  }
  return data;
}

// ---------------------------------------------------------------------------
// Изпълнение на инструментите. Всяка функция връща текст или хвърля ToolError.
// ---------------------------------------------------------------------------

const handlers = {
  async find_lecture(args) {
    const lecture = lectures.find((l) => l.number === args.number);
    if (!lecture) {
      throw new ToolError(`No lecture with number ${JSON.stringify(args.number)}. Lectures are numbered 1 to ${lectures.length}.`);
    }
    return `Lecture ${lecture.number}: ${lecture.title}\nTopics: ${topicsText(lecture)}`;
  },

  async search_lectures(args) {
    const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    if (!query) throw new ToolError('Give a non-empty "query" to search for.');
    const found = lectures.filter(
      (l) => String(l.title).toLowerCase().includes(query) || topicsText(l).toLowerCase().includes(query)
    );
    if (found.length === 0) return `No lectures match "${args.query}".`;
    return found.map((l) => `Lecture ${l.number}: ${l.title}`).join('\n');
  },

  async upcoming_events(args) {
    const params = new URLSearchParams({ upcoming: '1' });
    if (args.club_id !== undefined) params.set('club_id', String(requirePositiveInt(args.club_id, 'club_id')));
    const limit = args.limit === undefined ? 10 : requirePositiveInt(args.limit, 'limit');
    params.set('limit', String(Math.min(limit, 50)));

    const events = await api('GET', `/api/events?${params}`);
    if (!Array.isArray(events) || events.length === 0) return 'Няма предстоящи събития.';
    return `Предстоящи събития (${events.length}):\n` + events.map(formatEvent).join('\n');
  },

  async my_registrations() {
    const events = await api('GET', '/api/me/registrations');
    if (!Array.isArray(events) || events.length === 0) return 'Не си записан за нито едно събитие.';
    return `Записан си за (${events.length}):\n` + events.map(formatEvent).join('\n');
  },

  async register(args) {
    const id = requirePositiveInt(args.event_id, 'event_id');
    const data = await api('POST', `/api/events/${id}/registrations`);
    const title = data && data.event && data.event.title ? `„${data.event.title}“` : `#${id}`;
    return `Записан си за събитие ${title}.`;
  },

  async cancel_registration(args) {
    const id = requirePositiveInt(args.event_id, 'event_id');
    await api('DELETE', `/api/events/${id}/registrations/me`);
    return `Записването ти за събитие #${id} е отменено.`;
  },

  async draft_event(args) {
    const text = typeof args.text === 'string' ? args.text.trim() : '';
    if (!text) throw new ToolError('Полето text е празно. Опиши събитието с едно изречение.');
    if (text.length > 500) throw new ToolError('Описанието е над 500 символа. Съкрати го.');

    const draft = await api('POST', '/api/events/draft', { text });
    if (!draft || typeof draft.title !== 'string') {
      throw new ToolError('Приложението върна неочакван отговор за черновата.');
    }
    const tags = Array.isArray(draft.tags) && draft.tags.length ? draft.tags.join(', ') : 'няма';
    const source = draft.fallback ? ' (резервен вариант, без модел)' : '';
    return (
      `Чернова${source}:\n` +
      `Заглавие: ${draft.title}\n` +
      `Резюме: ${draft.summary || ''}\n` +
      `Тагове: ${tags}\n\n` +
      'Нищо не е записано. Организаторът трябва да прегледа и създаде събитието в приложението.'
    );
  },
};

// ---------------------------------------------------------------------------
// JSON-RPC диспечер
// ---------------------------------------------------------------------------

// Заявка = има id (число или низ). Без id или с id: null е известие и не получава отговор.
// (В MCP id никога не е null, затова такова съобщение не заслужава отговор.)
function isRequestMessage(msg) {
  return Boolean(msg) && msg.id !== undefined && msg.id !== null;
}

async function handle(msg) {
  const isRequest = isRequestMessage(msg);

  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return isRequest ? errorReply(msg.id, -32600, 'Invalid request') : null;
  }

  // Известие (без id) никога не получава отговор, каквото и да е методът,
  // включително notifications/initialized след initialize.
  // Не го и изпълняваме: tools/call без id иначе би записал потребителя, без никой да разбере.
  if (!isRequest) return null;

  switch (msg.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSIONS.includes(msg.params && msg.params.protocolVersion)
            ? msg.params.protocolVersion
            : PROTOCOL_VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      };

    case 'ping':
      return { jsonrpc: '2.0', id: msg.id, result: {} };

    case 'tools/list':
      return { jsonrpc: '2.0', id: msg.id, result: { tools } };

    case 'tools/call': {
      const name = msg.params && msg.params.name;
      const args = (msg.params && msg.params.arguments) || {};
      const run = Object.prototype.hasOwnProperty.call(handlers, name) ? handlers[name] : null;
      if (!run) return errorReply(msg.id, -32602, `Unknown tool: ${name}`);
      try {
        return textResult(msg.id, await run(args), false);
      } catch (err) {
        if (err instanceof ToolError) return textResult(msg.id, err.message, true);
        console.error(`[mcp] Неочаквана грешка в ${name}:`, err);
        return textResult(msg.id, `Вътрешна грешка в ${name}. Виж stderr на сървъра.`, true);
      }
    }

    default:
      return errorReply(msg.id, -32601, `Unknown method: ${msg.method}`);
  }
}

// ---------------------------------------------------------------------------
// Четене на stdin ред по ред. Опашката пази реда на отговорите,
// дори когато някой инструмент чака HTTP отговор.
// ---------------------------------------------------------------------------

const rl = readline.createInterface({ input: process.stdin, terminal: false });
let queue = Promise.resolve();

rl.on('line', (line) => {
  if (!line.trim()) return;
  console.error(`[mcp] <- ${line}`);

  queue = queue.then(async () => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send(errorReply(null, -32700, 'Parse error'));
      return;
    }
    try {
      const reply = await handle(msg);
      if (reply) send(reply);
    } catch (err) {
      console.error('[mcp] Грешка при обработка:', err);
      if (isRequestMessage(msg)) send(errorReply(msg.id, -32603, 'Internal error'));
    }
  });
});

console.error(`[mcp] ${SERVER_INFO.name} ${SERVER_INFO.version} стартира. APP_URL=${APP_URL}, токен: ${SESSION_TOKEN ? 'зададен' : 'липсва'}`);