'use strict';
// Проектните MCP инструменти (C4) срещу същата PGlite база, която ползва и HTTP приложението:
// така се вижда, че двете врати дават едно и също изречение (AC-13) и че MCP действа
// като потребителя на MCP_TOKEN и нищо повече (AC-14).
const test = require('node:test');
const { before, after } = test;
const assert = require('node:assert/strict');
const { startApp } = require('../helpers/http');
const f = require('../helpers/fixtures');
const { createProjectTools, projectToolsFromEnv, ToolError, INVALID_TOKEN, PROJECT_TOOL_NAMES } =
  require('../../mcp-server/tools');

const inDays = (d) => new Date(Date.now() + d * f.DAY);

let app;
let db;
before(async () => {
  app = await startApp();
  ({ db } = app);
  await f.createTag(db, 'турнир');
});
after(() => app.stop());

// Инструментите на потребителя с този токен, върху базата на app.
const toolsFor = (token, extra = {}) => createProjectTools({ token, getDb: () => db, log: () => {}, ...extra });
const call = (tools, name, args = {}) => tools.handlers[name](args);
const rejectsTool = (promise, message) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ToolError, err.stack);
  assert.equal(err.message, message);
  return true;
});

async function clubWith(role = 'member') {
  const club = await f.createClub(db);
  const organizer = await f.createUser(db);
  const user = await f.createUser(db);
  await f.addMember(db, organizer.id, club.id, 'organizer');
  await f.addMember(db, user.id, club.id, role);
  return { club, organizer, user, token: await f.createSession(db, user.id) };
}

// ---- AC-13 -------------------------------------------------------------------

test('AC-13 MCP register за пълно събитие -> ToolError (isError: true) със същото изречение като HTTP 409', async () => {
  const { club, organizer, user, token } = await clubWith();
  const other = await f.createUser(db);
  await f.addMember(db, other.id, club.id);
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(2), capacity: 1 });
  await f.register(db, other.id, id);

  const http = await app.call('POST', `/api/events/${id}/registrations`, { token, body: {} });
  assert.equal(http.status, 409);
  const { error } = await http.json();
  assert.equal(error, 'Събитието е пълно.');

  await rejectsTool(call(toolsFor(token), 'register', { event_id: id }), error);
  assert.equal(await f.registrationsOf(db, id), 1);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM registrations WHERE user_id = $1', [user.id]), 0);
});

test('AC-13 останалите откази на register минават през MCP със същите изречения (403, вече записан, започнало)', async () => {
  const { club, organizer, user, token } = await clubWith();
  const tools = toolsFor(token);
  const stranger = await f.createSession(db, (await f.createUser(db)).id);
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(2) });
  await rejectsTool(call(toolsFor(stranger), 'register', { event_id: id }), 'Присъедини се към клуба, за да се запишеш.');
  await f.register(db, user.id, id);
  await rejectsTool(call(tools, 'register', { event_id: id }), 'Вече си записан за това събитие.');
  const past = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(-1) });
  await rejectsTool(call(tools, 'register', { event_id: past }), 'Събитието вече е започнало.');
  await rejectsTool(call(tools, 'register', { event_id: 2147483647 }), 'Няма такова събитие.');
});

test('AC-13 register и cancel_registration през MCP пишат в същата таблица, която вижда HTTP', async () => {
  const { club, organizer, user, token } = await clubWith();
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(2), capacity: 3,
    title: 'Турнир по шах' });
  const tools = toolsFor(token);

  const text = await call(tools, 'register', { event_id: id });
  assert.match(text, /Записан си за „Турнир по шах“ \(#\d+\)\. Свободни места: 2 от 3\./);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM registrations WHERE user_id = $1 AND event_id = $2',
    [user.id, id]), 1);

  assert.match(await call(tools, 'cancel_registration', { event_id: id }), new RegExp(`#${id}`));
  assert.equal(await f.registrationsOf(db, id), 0);
  await rejectsTool(call(tools, 'cancel_registration', { event_id: id }), 'Не си записан за това събитие.');
});

test('AC-13 event_id, който не е цяло число от 1 до 2147483647, се отказва още в MCP', async () => {
  const { token } = await clubWith();
  const tools = toolsFor(token);
  for (const bad of [undefined, '5', 0, -1, 1.5, 2147483648]) {
    await assert.rejects(call(tools, 'register', { event_id: bad }), (err) => err instanceof ToolError
      && /event_id/.test(err.message) && /2147483647/.test(err.message));
    await assert.rejects(call(tools, 'cancel_registration', { event_id: bad }), ToolError);
  }
});

// ---- AC-14 -------------------------------------------------------------------

test('AC-14 my_registrations връща само записванията на потребителя на MCP_TOKEN', async () => {
  const { club, organizer, user, token } = await clubWith();
  const other = await f.createUser(db);
  await f.addMember(db, other.id, club.id);
  const mine = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(3), title: 'Моето събитие' });
  const theirs = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(4), title: 'Чуждо събитие' });
  await f.register(db, user.id, mine);
  await f.register(db, other.id, theirs);

  const text = await call(toolsFor(token), 'my_registrations');
  assert.match(text, /Моето събитие/);
  assert.doesNotMatch(text, /Чуждо събитие/);
  assert.match(text, /^Записан си за 1 събитие:/);

  const empty = await f.createSession(db, (await f.createUser(db)).id);
  assert.equal(await call(toolsFor(empty), 'my_registrations'), 'Не си записан за нито едно предстоящо събитие.');
});

test('AC-14 липсващ MCP_TOKEN -> „Невалиден MCP токен.“ за всеки проектен инструмент, без да се отваря базата', async () => {
  assert.equal(INVALID_TOKEN, 'Невалиден MCP токен.');
  let opened = 0;
  for (const token of [undefined, '', '   ']) {
    const tools = createProjectTools({ token, getDb: () => { opened += 1; return db; } });
    for (const name of PROJECT_TOOL_NAMES) {
      await rejectsTool(call(tools, name, { event_id: 1, text: 'x' }), INVALID_TOKEN);
    }
  }
  assert.equal(opened, 0);
});

test('AC-14 невалиден токен (няма такъв ред в sessions) -> „Невалиден MCP токен.“', async () => {
  const tools = toolsFor('nyama-takav-token');
  for (const name of PROJECT_TOOL_NAMES) {
    await rejectsTool(call(tools, name, { event_id: 1, text: 'x' }), INVALID_TOKEN);
  }
});

test('AC-14 изтекъл токен -> „Невалиден MCP токен.“ и редът в sessions се изтрива', async () => {
  const user = await f.createUser(db);
  const token = await f.createSession(db, user.id);
  // Сесия, създадена преди 8 дни и изтекла преди 1 (CHECK: expires_at > created_at).
  await db.query('UPDATE sessions SET created_at = $1, expires_at = $2 WHERE user_id = $3',
    [new Date(Date.now() - 8 * f.DAY), new Date(Date.now() - f.DAY), user.id]);
  await rejectsTool(call(toolsFor(token), 'my_registrations'), INVALID_TOKEN);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM sessions WHERE user_id = $1', [user.id]), 0);
});

test('AC-14 токенът е обикновена сесия: след изход през HTTP MCP вече не работи', async () => {
  const user = await f.createUser(db);
  const token = await f.createSession(db, user.id);
  const tools = toolsFor(token);
  assert.equal(await call(tools, 'my_registrations'), 'Не си записан за нито едно предстоящо събитие.');
  const res = await app.call('POST', '/api/auth/logout', { token, body: {} });
  assert.equal(res.status, 204);
  await rejectsTool(call(tools, 'my_registrations'), INVALID_TOKEN);
});

test('AC-14 няма администраторска роля: нито колона в users, нито роля освен organizer/member, нито такъв инструмент', async () => {
  const { rows } = await db.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'users'");
  const columns = rows.map((r) => r.column_name);
  assert.ok(columns.includes('email'));
  for (const c of columns) assert.doesNotMatch(c, /admin|role|staff|super/i);
  const user = await f.createUser(db);
  const club = await f.createClub(db);
  await assert.rejects(db.query(
    "INSERT INTO club_memberships (user_id, club_id, role) VALUES ($1, $2, 'admin')", [user.id, club.id]));
  assert.deepEqual([...PROJECT_TOOL_NAMES].sort(),
    ['cancel_registration', 'draft_event', 'my_registrations', 'register', 'upcoming_events']);
  const tools = toolsFor('x');
  assert.deepEqual(tools.definitions.map((t) => t.name), PROJECT_TOOL_NAMES);
});

// ---- останалите инструменти -----------------------------------------------------

test('upcoming_events: свободните места идват готови от сервиза; филтър по клуб; limit по подразбиране 10', async () => {
  const { club, organizer, user, token } = await clubWith();
  const id = await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(1), capacity: 4,
    title: 'Близко събитие', place: 'Зала 7', tags: ['турнир'] });
  await f.register(db, user.id, id);
  const tools = toolsFor(token);

  const text = await call(tools, 'upcoming_events', { club_id: club.id });
  assert.match(text, /^Предстоящи събития \(1\):/);
  assert.match(text, new RegExp(`#${id} Близко събитие \\| .+ \\| Зала 7 \\| клуб: ${club.name} \\| тагове: турнир \\| свободни места: 3 от 4 \\| записан си`));

  for (let i = 0; i < 11; i += 1) {
    await f.createEvent(db, { clubId: club.id, createdBy: organizer.id, startsAt: inDays(5 + i) });
  }
  assert.match(await call(tools, 'upcoming_events', { club_id: club.id }), /^Предстоящи събития \(10\):/);
  assert.match(await call(tools, 'upcoming_events', { club_id: club.id, limit: 2 }), /^Предстоящи събития \(2\):/);
  await rejectsTool(call(tools, 'upcoming_events', { limit: 51 }), 'Броят трябва да е цяло число от 1 до 50.');
  await rejectsTool(call(tools, 'upcoming_events', { club_id: 'x' }), 'Невалиден клуб.');
  const emptyClub = await f.createClub(db);
  assert.equal(await call(tools, 'upcoming_events', { club_id: emptyClub.id }), 'Няма предстоящи събития.');
});

test('draft_event: организатор получава чернова без запис; без модел е резервна; член -> отказът от сервиза', async () => {
  const { token } = await clubWith('organizer');
  const events = await f.count(db, 'SELECT count(*) AS n FROM events');
  const text = await call(toolsFor(token), 'draft_event', { text: 'Турнир по шах за начинаещи' });
  assert.match(text, /^Чернова \(резервна, без модела\):/);
  assert.match(text, /Заглавие: Турнир по шах за начинаещи/);
  assert.match(text, /Тагове: турнир/);
  assert.match(text, /Нищо не е записано/);
  assert.equal(await f.count(db, 'SELECT count(*) AS n FROM events'), events);

  const model = { draft: async () => ({ title: 'Шахматен турнир', summary: 'За начинаещи.', tags: [] }) };
  const withModel = await call(toolsFor(token, { model }), 'draft_event', { text: 'Турнир по шах' });
  assert.match(withModel, /^Чернова от модела:/);
  assert.match(withModel, /Тагове: няма/);

  const { token: memberToken } = await clubWith();
  await rejectsTool(call(toolsFor(memberToken), 'draft_event', { text: 'x' }),
    'Само организатор на клуб може да прави чернови.');
  await rejectsTool(call(toolsFor(token), 'draft_event', { text: 'а'.repeat(301) }),
    'Опиши събитието с едно изречение до 300 знака.');
});

test('всеки проектен инструмент има описание ≥ 20 знака и inputSchema', () => {
  for (const t of toolsFor('x').definitions) {
    assert.ok(t.description.length >= 20, t.name);
    assert.equal(t.inputSchema.type, 'object', t.name);
  }
});

test('неочаквана грешка (не ServiceError) не се превръща в ToolError: server.js я показва като вътрешна', async () => {
  const user = await f.createUser(db);
  const token = await f.createSession(db, user.id);
  const broken = createProjectTools({ token, getDb: () => ({ query: async () => { throw new Error('db down'); } }) });
  await assert.rejects(call(broken, 'my_registrations'), (err) => !(err instanceof ToolError) && err.message === 'db down');
});

// ---- връзка от средата (ленива) ---------------------------------------------------

test('projectToolsFromEnv: без DATABASE_URL инструментът казва какво липсва; без токен — невалиден токен', async () => {
  const noDb = projectToolsFromEnv({ MCP_TOKEN: 'some-token' });
  await rejectsTool(call(noDb, 'my_registrations'),
    'Липсва DATABASE_URL. Сложи го в .env: MCP сървърът работи със същата база като приложението.');
  await noDb.close();
  const noToken = projectToolsFromEnv({});
  await rejectsTool(call(noToken, 'my_registrations'), INVALID_TOKEN);
  await noToken.close();
});

test('projectToolsFromEnv: връзката се отваря едва при първото извикване и close() я затваря', async () => {
  const tools = projectToolsFromEnv({ MCP_TOKEN: 'some-token', DATABASE_URL: 'postgres://u:p@127.0.0.1:1/none' });
  await assert.rejects(call(tools, 'my_registrations'), (err) => !(err instanceof ToolError));
  await tools.close();
  await tools.close(); // втори път — без грешка
});

test('projectToolsFromEnv: невалиден MODEL_NAME се казва в stderr и черновите са резервни; сървърът не пада', async () => {
  const lines = [];
  const tools = projectToolsFromEnv({ MCP_TOKEN: 'x', GEMINI_API_KEY: 'k3y-value', MODEL_NAME: 'a b' },
    { log: (s) => lines.push(s) });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /MODEL_NAME/);
  assert.doesNotMatch(lines[0], /k3y-value/);
  await tools.close();
});
