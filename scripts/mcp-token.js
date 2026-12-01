'use strict';
// Издава MCP_TOKEN: обикновена сесия на съществуващ потребител с парола, през същата
// authService.login като HTTP входа (AC-14). Живее 7 дни, без удължаване, като всяка сесия.
// Употреба:
//   npm run mcp-token -- ivan@example.com
// Паролата се пита скрито (или се чете от първия ред на stdin, ако не е терминал).
// Токенът се печата веднъж на stdout и никъде не се записва; всичко друго отива в stderr.
// Отнемане: изход от сесията или изтриване на реда в sessions; иначе изтича сам.
const readline = require('node:readline');
const { createPgDb } = require('../src/data/db');
const { createAuthService } = require('../src/services/authService');
const { isServiceError } = require('../src/services/errors');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
    if (process.stdin.isTTY) {
      process.stderr.write(question);
      // Не показваме въведените знаци: readline пише само новия ред.
      rl._writeToOutput = (s) => { if (s === '\r\n' || s === '\n') process.stderr.write(s); };
    }
    rl.question(process.stdin.isTTY ? '' : question, (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stderr.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Липсва DATABASE_URL. Сложи го в .env: токенът важи само за тази база.');
    process.exitCode = 1;
    return;
  }
  const email = process.argv[2];
  if (!email) {
    console.error('Употреба: npm run mcp-token -- <имейл>');
    process.exitCode = 1;
    return;
  }
  const password = await askHidden(`Парола за ${email}: `);
  const db = createPgDb(url);
  try {
    const { user, token, expiresAt } = await createAuthService(db).login({ email, password });
    console.error(`Сесия за ${user.email} до ${expiresAt.toISOString()}. Сложи реда отдолу в .env:`);
    console.log(`MCP_TOKEN=${token}`);
  } catch (err) {
    if (!isServiceError(err)) throw err;
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

// Само съобщението, никога адреса на базата.
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
