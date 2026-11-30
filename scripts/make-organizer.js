'use strict';
// Прави съществуващ потребител организатор на клуб (вариант A от Фаза 2: няма администратор,
// първия организатор назначава авторът оттук). Употреба:
//   npm run make-organizer -- ivan@example.com "Шахматен клуб"
const { createPgDb } = require('../src/data/db');
const { makeOrganizer } = require('../src/data/memberships');

const MESSAGES = {
  promoted: (email, club) => `${email} вече е организатор на „${club}“.`,
  already: (email, club) => `${email} и преди беше организатор на „${club}“. Нищо не е променено.`,
  no_user: (email) => `Няма потребител с имейл ${email}. Нека първо се регистрира.`,
  no_club: (email, club) => `Няма клуб „${club}“. Пусни npm run seed или провери името.`,
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Липсва DATABASE_URL. Сложи го в .env (локално) или в настройките на хостинга.');
    process.exitCode = 1;
    return;
  }
  const [rawEmail, club] = process.argv.slice(2);
  if (!rawEmail || !club) {
    console.error('Употреба: npm run make-organizer -- <имейл> "<име на клуб>"');
    process.exitCode = 1;
    return;
  }
  const email = rawEmail.trim().toLowerCase(); // както authService пази имейла
  const db = createPgDb(url);
  try {
    const result = await makeOrganizer(db, email, club);
    console.log(MESSAGES[result](email, club));
    if (result === 'no_user' || result === 'no_club') process.exitCode = 1;
  } finally {
    await db.close();
  }
}

// Само съобщението, никога адреса на базата.
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
