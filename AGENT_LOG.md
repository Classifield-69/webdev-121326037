# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->

## 2026-11-30 · План на разработката (docs/PLAN.md)
- Goal: да прочета AGENTS.md, docs/REQUIREMENTS.md, SPEC.md, docs/UI.md и упражнения 1–5 и да предложа SPEC.md и план по фази за „Клубни събития“ (текстов вариант с Gemini).
- Delegated: четенето на петте страници с упражнения на подагент; черновата на SPEC.md и плана — на агента.
- Checkpoints: два въпроса преди плана (read_poster → draft_event; чист HTML/CSS/JS); планът е показан за одобрение преди запис на каквото и да е.
- Went wrong: агентът написа цяла чернова на SPEC.md с критерии AC-1…AC-46, въпреки че Упр. 2 казва, че спецификацията и критериите се пишат от студента, а агентът само ги критикува. Отхвърлих я; SPEC.md не е променен. Агентът предложи и гейт 100% за services, а аз реших само 80% общо.
- Changed by hand: от плана махнах съдържанието за SPEC.md и колоната с AC; гейтът за покритие стана само ≥ 80% общо; фаза 0 (MCP сървърът от Упр. 1) остава за мен, агентът само обяснява и преглежда. Записан е само docs/PLAN.md.

## 2026-11-30 · Критика на SPEC.md
- Goal: бележки по SPEC.md спрямо docs/REQUIREMENTS.md и `node checks/ex2.mjs` (21/31): непокрити изисквания, неясни AC, непопълнени секции.
- Delegated: само прегледът; агентът не пипа SPEC.md и не дава готови формулировки на AC.
- Checkpoints: изпълнен `node checks/ex2.mjs`; бележките са дадени в чата.
- Went wrong: нищо в тази стъпка. Открит е пропуск в самата проверка: „no id is used twice“ минава, макар AC-1 да е два пъти, защото `acceptanceIds` маха дубликатите.
- Changed by hand: предстои — авторът поправя SPEC.md.

## 2026-11-30 · Ревю и поправки на mcp-server/server.js
- Goal: ревю на server.js (написан от автора, 12/12 на check.mjs) спрямо Упр. 1, изисквания 17–20, сигурност и маршрутите в PLAN.md; после поправки точка по точка.
- Delegated: прегледът и записът на одобрените промени. Всяка промяна е показана като diff и записана едва след „да“ от автора; след всяка — `node mcp-server/check.mjs -- npm run --silent mcp` (12/12 всеки път) и ръчна проба с printf.
- Checkpoints: т. 1 — авторът избра вариант B (инструментите импортират src/services/), проектните инструменти остават HTTP клиент до Фаза 6. Записани в server.js: MCP_SESSION_TOKEN → MCP_TOKEN; известие без id не се изпълнява и не получава отговор; DELETE …/registrations/me (по AC-11); диапазонът на find_lecture от данните (10, не 12) + minimum/maximum; спиране при старт без lectures.json; горна граница 2147483647 за id; изричен списък с версии на протокола; една функция isRequestMessage; валидиран MCP_TIMEOUT_MS; махнат недостижим код след ранния return. В PLAN.md: решение B, решение за лога, таблица с маршрути за Фаза 3, задачи за Фаза 6 (т. 2, 4, 7, 8, 10 зависят от несъществуващи сервизи).
- Went wrong: server.js вече съдържа петте проектни инструмента преди одобрен SPEC и преди да има src/; изпраща Bearer, а SPEC описва бисквитка sid — нямаше да работи с планирания auth. check.mjs не хваща известие с метод на заявка (т. 9), затова 12/12 не значеше „коректен“. checks/ex3.mjs минаваше „calls the service layer“ само заради думата service в коментар. Ръчната проба за MCP_TIMEOUT_MS=-5 удари отказана връзка, а не таймаут — доказва само, че няма изключение, не стойността 8000. Отговорът на автора за т. 1 пристигна отрязан („нструменти остават…“); агентът го прие като вариант B и го каза изрично.
- Changed by hand: авторът отказа т. 5 — пълният входящ ред остава в stderr, за да се вижда при грешка (записано в PLAN.md като решение и отворен въпрос заради AGENTS.md и изискване 16). `.env.example` (MCP_TOKEN) остава за Фаза 1. Колоната „Who may call it“ в SPEC.md (т. 8) и празната таблица MCP tools остават за автора.

## 2026-11-30 · Фаза 2: база и миграции
- Goal: схема и номерирани миграции за users, identities, sessions, clubs, club_memberships, tags, events, event_tags, registrations; runner с schema_migrations; PGlite в тестовете, pg + DATABASE_URL от .env за Neon.
- Delegated: предложение за схема, тестове, src/data/db.js, src/data/migrate.js, scripts/migrate.js, migrations/001–004. Всяка стъпка показана и записана след „да“; тестовете — преди кода.
- Checkpoints: одобрена схема (без admin; club_memberships; клубове и организатори по вариант A — seed + CLI скрипт); инсталирани pg и -D @electric-sql/pglite; от Фаза 1 само скриптове test и migrate; бележка в PLAN.md (Фаза 3) за теста на AC-8 с две връзки. Seed (src/data/seed.js, scripts/seed.js, npm run seed): 5 клуба и 14 тага, идемпотентен, без потребители и събития; списъците одобрени преди запис. npm test: 38/38; покритие src/ 97% редове, 98% разклонения (без скрипт coverage — Фаза 8; непокрит е само createPgDb). npm run migrate и npm run seed без .env спират с „Липсва DATABASE_URL“.
- Went wrong: агентът първо предложи admin роля, защото така гласеше заявката; SPEC (Non-goals, AC-14) я забранява, затова беше върната на автора за решение. Първата партида тестове падаше само на „Cannot find module“, тоест червеното не доказваше, че всеки тест хваща грешна логика. Агентът очакваше код 23503 при ON DELETE RESTRICT; проба в PGlite показа 23001, преди тестът да бъде показан. Seed със събития е блокиран: events.created_by е NOT NULL, а потребители в seed има едва от Фаза 4. Миграциите не са пускани срещу Neon — само срещу PGlite.
- Changed by hand: —

## 2026-11-30 · Фаза 1: Express приложение, config, старт, статичен frontend
- Goal: src/config.js, src/app.js, src/server.js, src/middleware/errors.js, public/index.html, скрипт start; AGENTS.md (Commands, Conventions, Layers).
- Delegated: план, тестове и код; всяка стъпка показана и записана след „да“. Тестовете записани първи с празни заготовки: 22 нови теста паднаха всеки на своето твърдение (не на „Cannot find module“), после 60/60.
- Checkpoints: одобрено — само DATABASE_URL задължителен (SESSION_SECRET във Фаза 4), /health без база, coverage скриптът остава за Фаза 8, инсталиран express@5.3.0. npm test 60/60; покритие src/ 97.8% редове, 94.7% разклонения. npm start с .env: /health 200, / 200, /api/x 404 JSON, невалиден JSON 400.
- Went wrong: агентът твърдеше, че server.js няма да влезе в покритието, защото тестът го пуска в отделен процес; Node го брои (87.8% редове, 62.5% разклонения; непокрити — зает порт и грешка при затваряне на пула). Два теста бяха записани малко различно от показаното (existsSync в теста за AC-16, ред на декларациите в config теста) — казано на автора след записа, а не преди. Стартът срещу Neon не доказва връзка с базата: пулът е ленив и не е пусната заявка. Непознат адрес извън /api връща HTML 404 на Express — за Фаза 7.
- Changed by hand: —
