// mcp-server/server.js
// MCP сървър за „Студентски клубове по интереси“ (тема „Клубни събития“).
// JSON-RPC 2.0 през stdio, по един JSON обект на ред, без SDK.
//
// Инструменти:
//   От Упражнение 1 (локални данни от lectures.json):
//     find_lecture, search_lectures
//   От проекта (mcp-server/tools.js: викат същите функции от src/services/ като HTTP маршрутите,
//   с обикновен сесиен токен, никога като админ):
//     upcoming_events, my_registrations, register, cancel_registration, draft_event
//
// Настройки (environment variables от .env чрез `npm run mcp`, никога в repo-то):
//   MCP_TOKEN          сесиен токен на ОБИКНОВЕН потребител (npm run mcp-token -- <имейл>)
//   DATABASE_URL       същата база като приложението; отваря се при първия проектен инструмент
//   GEMINI_API_KEY, MODEL_NAME  за draft_event; без ключ черновата е резервната
//
// Правило: stdout е само за JSON-RPC отговори. Всичко останало отива в stderr,
// и то само method и id на заявката — без аргументите и без токена (решение на автора, 2026-11-30).

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { projectToolsFromEnv, ToolError } = require('./tools');

// ---------------------------------------------------------------------------
// Настройки
// ---------------------------------------------------------------------------

const SERVER_INFO = { name: 'club-events', version: '0.3.0' };
// Версиите на MCP, които сървърът поддържа. Първата е най-новата.
// Частта, която ползваме (initialize, tools/list, tools/call с text и isError), е еднаква в трите.
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const project = projectToolsFromEnv(process.env);
const HAS_TOKEN = Boolean((process.env.MCP_TOKEN || '').trim());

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
  ...project.definitions,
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

  ...project.handlers,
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
        // Само вид и код: съобщението на грешка от базата може да повтаря стойности от аргументите.
        console.error(`[mcp] Неочаквана грешка в tools/call id=${msg.id}: ${errorKind(err)}`);
        return textResult(msg.id, `Вътрешна грешка в ${name}. Виж stderr на сървъра.`, true);
      }
    }

    default:
      return errorReply(msg.id, -32601, `Unknown method: ${msg.method}`);
  }
}

// ---------------------------------------------------------------------------
// Четене на stdin ред по ред. Опашката пази реда на отговорите,
// дори когато някой инструмент чака базата или модела.
// ---------------------------------------------------------------------------

function errorKind(err) {
  return [err && err.name, err && err.code].filter(Boolean).join(' ') || 'Error';
}

// В лога: само method и id. Аргументите (текстът на draft_event, имената на инструментите) — никога.
function logRequest(msg) {
  const method = msg && typeof msg.method === 'string' ? msg.method : '(без method)';
  const id = msg && msg.id !== undefined ? ` id=${JSON.stringify(msg.id)}` : '';
  console.error(`[mcp] <- ${method}${id}`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
let queue = Promise.resolve();

rl.on('line', (line) => {
  if (!line.trim()) return;

  queue = queue.then(async () => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      console.error('[mcp] <- (невалиден JSON)');
      send(errorReply(null, -32700, 'Parse error'));
      return;
    }
    logRequest(msg);
    try {
      const reply = await handle(msg);
      if (reply) send(reply);
    } catch (err) {
      console.error(`[mcp] Грешка при обработка: ${errorKind(err)}`);
      if (isRequestMessage(msg)) send(errorReply(msg.id, -32603, 'Internal error'));
    }
  });
});

// Клиентът затвори stdin: изчакваме текущите отговори и затваряме връзката с базата,
// иначе отвореният pg.Pool държи процеса жив.
rl.on('close', () => {
  queue = queue.then(() => project.close()).catch((err) => {
    console.error(`[mcp] Грешка при затваряне на базата: ${errorKind(err)}`);
  });
});

console.error(`[mcp] ${SERVER_INFO.name} ${SERVER_INFO.version} стартира. Токен: ${HAS_TOKEN ? 'зададен' : 'липсва'}.`);