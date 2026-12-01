'use strict';
// Истинският mcp-server/server.js през stdio, без .env и без база (както в CI):
// ToolError става result с isError: true, а stderr съдържа само method и id (решение на автора).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', '..', 'mcp-server', 'server.js');
const SECRET_TEXT = 'тайно-описание-1234';
const SECRET_TOKEN = 'token-value-that-must-not-be-logged';

// Пуска сървъра с дадената среда, праща съобщенията и чака отговор на всяко с id.
async function session(env, messages) {
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH, ...env }, stdio: 'pipe' });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (c) => { stdout += c; });
  child.stderr.setEncoding('utf8').on('data', (c) => { stderr += c; });
  const want = messages.filter((m) => m.id !== undefined).length;
  for (const m of messages) child.stdin.write(`${JSON.stringify(m)}\n`);
  const deadline = Date.now() + 5000;
  while (stdout.split('\n').filter(Boolean).length < want && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  const replies = stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { replies, stderr, code, byId: (id) => replies.find((r) => r.id === id) };
}

const callTool = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('AC-14 server.js без MCP_TOKEN: проектен инструмент -> isError: true „Невалиден MCP токен.“; процесът спира сам', async () => {
  const s = await session({}, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    callTool(3, 'my_registrations', {}),
    callTool(4, 'find_lecture', { number: 1 }),
  ]);
  assert.equal(s.code, 0);
  const names = s.byId(2).result.tools.map((t) => t.name);
  assert.deepEqual(names, ['find_lecture', 'search_lectures', 'upcoming_events', 'my_registrations', 'register',
    'cancel_registration', 'draft_event']);
  assert.deepEqual(s.byId(3).result, { content: [{ type: 'text', text: 'Невалиден MCP токен.' }], isError: true });
  assert.equal(s.byId(4).result.isError, false);
});

test('AC-14 server.js с токен, но без DATABASE_URL: isError с причината; stderr има само method/id, без аргументи и токен', async () => {
  const s = await session({ MCP_TOKEN: SECRET_TOKEN }, [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    callTool(2, 'draft_event', { text: SECRET_TEXT }),
  ]);
  assert.equal(s.byId(2).result.isError, true);
  assert.match(s.byId(2).result.content[0].text, /DATABASE_URL/);
  assert.match(s.stderr, /tools\/call id=2/);
  assert.match(s.stderr, /initialize id=1/);
  assert.doesNotMatch(s.stderr, new RegExp(SECRET_TEXT));
  assert.doesNotMatch(s.stderr, new RegExp(SECRET_TOKEN));
  assert.doesNotMatch(s.stderr, /draft_event/); // и името на инструмента е аргумент
});
