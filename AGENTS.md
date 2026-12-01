# Instructions for the agent

Read this file at the start of every session. Keep it short and correct; update it when the project changes.

## Project
<!-- One or two sentences: what the app does and for whom. Link SPEC.md. -->
Клубни събития: организатори на студентски клубове публикуват събития с ограничен брой места; членовете се записват и отписват.
See `SPEC.md` for goals, non-goals and acceptance criteria.

## Commands
<!-- How to install, run, test. Keep these exact and working. -->
- Install: `npm install`
- Run: `npm start` (http://localhost:3000; чете .env; без DATABASE_URL спира с код 1 и назовава променливата)
- Test: `npm test` (PGlite в паметта, без DATABASE_URL и мрежа; тестът за AC-8 с реален Postgres е skip)
- Test срещу Postgres: `npm run test:pg` (AC-8 с отделни `pg` връзки; чете `TEST_DATABASE_URL` от .env — Neon клон `test`; отказва, ако е равен на DATABASE_URL)
- Организатор: `npm run make-organizer -- <имейл> "<име на клуб>"` (потребителят трябва да е регистриран; DATABASE_URL от .env)
- Migrate: `npm run migrate` (чете DATABASE_URL от .env или от средата)
- Seed: `npm run seed` (след migrate; само клубове и тагове, идемпотентен)
- Coverage: `npm run coverage` (= `coverage:services` 100% редове/функции/разклонения за `src/services/**` и `coverage:all` ≥ 80% редове/разклонения за `src/**`; пада с код 1 под прага)
- Docker: `docker build -t webdev .` и `docker run --rm -p 3000:3000 --env-file .env webdev` (при старт: migrate → seed → server; `NODE_ENV=production`)
- Разгръщане: Render Free (Docker, Frankfurt), база — Neon клон `production`; адресът е `liveUrl` в `course.json`; проверка `node checks/ex4.mjs`
- Тайни в историята: `npm run secrets:history` (търси стойностите от `.env` във всеки commit; печата само имена и брой, изход 1 при съвпадение) и gitleaks: `docker run --rm -v "$PWD:/repo:ro" ghcr.io/gitleaks/gitleaks:v8.21.2 git /repo --redact --no-banner -v`
- MCP server: `npm run mcp` (зарежда `.env`: `MCP_TOKEN`, `DATABASE_URL`, `GEMINI_API_KEY`); проверка `node mcp-server/check.mjs -- npm run --silent mcp`; в Claude Code — `.mcp.json` (сървър `club-events`)
- MCP токен: `npm run mcp-token -- <имейл>` (пита паролата скрито, вика `authService.login`, печата `MCP_TOKEN=…` веднъж; сесия от 7 дни в базата от `DATABASE_URL`)

## Conventions
<!-- Folder layout, naming, where business rules live, how errors are returned to the client. -->
- `src/config.js` е единственото място, откъдето приложението чете `process.env`. `PUBLIC_BASE_URL` и `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` не са задължителни, но двата Google ключа се задават заедно и изискват `PUBLIC_BASE_URL` (https в продукция). Отделните скриптове в `scripts/` четат `DATABASE_URL` сами.
- `src/app.js` сглобява приложението без `listen`; `src/server.js` го стартира и спира при SIGTERM/SIGINT.
- Грешка към клиента: `{ "error": "<изречение на български>" }` без stack trace (`src/middleware/errors.js`). Детайлът на 500 отива само в лога на сървъра.
- Сервизът отказва с `ServiceError` от `src/services/errors.js` (`validation`, `unauthorized`, `forbidden`, `notFound`, `conflict` + изречение) и не знае за HTTP статуси. Видът става статус (400/401/403/404/409) само в `src/middleware/errors.js`; MCP показва същото изречение с `isError: true`.
- Сесия: бисквитка `sid` (HttpOnly, SameSite=Lax, Path=/, Secure в продукция); в `sessions` е само SHA-256 на токена. `loadUser` закача `req.user` (или `null`) за всяко `/api`; `requireUser` дава 401; 403 идва само от сервизите. POST/PUT/PATCH под `/api` изискват `Content-Type: application/json` (иначе 415).
- Покритието на Node брои само заредени файлове; `test/services/all-loaded.test.js` зарежда всеки файл от `src/services/`, за да не мине сервиз без тестове през гейта.
- Тестовете в `test/` следват структурата на `src/`. HTTP тестовете ползват вградения `fetch` срещу `app.listen(0)`; базата в тестовете е PGlite (`test/helpers/testDb.js`).
- Всяка страница в `public/` има `lang="bg"`, viewport meta и `<title>` (тестът за AC-16 го проверява).
- Интерфейс: цветове, шрифт, отстояния, радиуси и `font-size` — само `var(--…)` от `public/css/tokens.css` или 0 (AC-15, `test/public/css.test.js`); без `style=`, `<style>` и `.style.`. Нов цвят иска стойност и за тъмната тема и двойка в `test/public/contrast.test.js`. Текстът от API-то влиза в DOM само като текстов възел (`public/js/dom.js` `el`), никога с `innerHTML`.
- `public/js/` са ES модули (`public/js/package.json` с `"type": "module"`); логиката без DOM (`api.js`, `state.js`, `cards.js`, `auth.js`, `event-rules.js`, `format.js`) се тества в Node с `import()` в `test/public/`. Страниците (`events.js`, `my.js`, …) не се тестват автоматично — проверка в браузъра, записана в `docs/UI.md`.
- Всяка заявка от интерфейса минава през `public/js/api.js`: грешката е `ApiError` с изречение (AC-17), 401 праща към `/login.html?next=…`; `next` минава през `safeNext` (само път от същия сайт).

## Layers
<!-- Fill in the file or folder for each layer. -->
Requests arrive two ways and both end in the same place:

- HTTP route handler → service → data access → database
- MCP tool → **the same service** → data access → database

A route handler reads the request and turns a result into a status code. A service holds the
rules and knows nothing about HTTP or about MCP. Only the data layer writes SQL. An MCP tool
that talks to the database directly is a second, unguarded way into your data: never add one.

- UI: `public/` — `index.html` (пренасочва), `login.html`, `events.html`, `my.html`, `clubs.html`, `event-form.html`; `public/css/` (`tokens.css`, `app.css`); `public/js/` (`api.js` — единственото място с `fetch`, `state.js` — четирите състояния, `nav.js`, `dom.js`, `form.js`, `card-view.js`, логика без DOM и по един модул на екран). Говори със сървъра само през `/api`.
- HTTP: `src/app.js`, `src/middleware/` (`errors.js`, `session.js`, `requireJson.js`), `src/routes/` (`auth.js` — локален вход и `/api/auth/google`, `/api/auth/google/callback` (след вход → `/events.html`, грешка или без настроен Google → `/login.html?auth_error=<код>`), `clubs.js`, `events.js` — събития и записвания, `me.js`, `tags.js`, `params.js` — низ → число без отказ)
- Services: `src/services/` (`errors.js`, `validate.js` — `isId`/`requireUser`, `passwords.js`, `authService.js`, `clubService.js`, `eventService.js`, `registrationService.js`, `tagService.js`, `draftService.js` — чернова с модел, `draftFallback.js` — резервната чернова); всеки сервиз се прави с `createXService(db)` в `src/app.js`; правилата с време получават `now` отвън
- Вход с Google: `src/auth/google.js` — единственото място с адресите на Google (authorization code + PKCE, проверка на `iss`/`aud`/`exp`); правилата за свързване са в `authService.signInWithGoogle`. Не е в `src/routes/` заради `checks/ex3.mjs`. Тестовете подават фалшив клиент на `createApp({ google })`.
- Data: `src/data/` (`db.js`, `migrate.js`, `seed.js`, `users.js`, `sessions.js`, `identities.js`, `clubs.js`, `memberships.js`, `events.js`, `tags.js`, `registrations.js`); `free_seats` се смята в SQL в `events.js`, `events.lockById` (`FOR UPDATE`) е общото заключване за записване и смяна на капацитета
- Модел: `src/model/geminiClient.js` — единственото място с доставчика; вика се само от `draftService`
- Тестови помощници: `test/helpers/` (`testDb.js`, `fixtures.js` — данни направо със SQL, `http.js` — app на порт 0 + fetch с `sid`; `startApp({ model, config })`)
- База: PostgreSQL (Neon); схемата е в `migrations/`
- MCP: `mcp-server/server.js` (протоколът и инструментите от Упр. 1; stderr — само `method` и `id`), `mcp-server/tools.js` (петте проектни инструмента → `src/services/`; токенът през `authService.findSessionByToken` при всяко извикване; връзката с базата — лениво)

## The model feature
<!-- Provider, env var, and the call site. -->
- The provider is named in exactly one file: `src/model/geminiClient.js` (Gemini през REST, ключ в заглавката `x-goog-api-key`, `thinkingLevel: "low"`, без `temperature`, `maxOutputTokens` 2048 — мисленето се брои в него; Gemini 3 не приема `thinkingBudget: 0`). Тестовете на HTTP слоя не го импортират, иначе `checks/ex3.mjs` ги брои за „model call in the HTTP layer“.
- The key comes from an environment variable and is never committed or logged.
- Every call has a timeout and a deterministic fallback, so the app still works when the provider is down or rate-limited.
- The model's output is re-checked against real data before anything is saved or shown.
- Tests never call the provider: they pass in a fake client.

## The MCP server
<!-- Where it lives and how it authenticates. -->
- Lives in `mcp-server/`, grew out of Exercise 1.
- Every tool calls a service function; none touches the data layer or the database directly.
- It carries a user, and enforces exactly the same authorization rules as the HTTP API.
- Adding a tool means adding a row to the table in `SPEC.md` too.

## Tests and coverage
- Every acceptance criterion in `SPEC.md` has an id like `AC-3`, and a test whose title contains that id.
- The coverage gate runs in CI: 100% of the service layer, 80% overall.
- Покритието на Node (V8) не брои операндите на `||`/`&&` като разклонения: правило, което трябва да има свой тест, се пише като отделен `if` (виж B3 в AGENT_LOG).
- CI е на Node 22, локално може да е по-нова версия: преди push пусни и с Node 22. Фалшив `fetch`, който чака `abort`, трябва да държи процеса жив, както истинският държи сокет (`untilAborted` в `test/model/geminiClient.test.js`). Таймерът на `AbortSignal.timeout` е `unref`, затова в Node 22 файл без сървър иначе завършва преди таймаута и `node:test` отменя теста и всички след него (`cancelled`, изход 1, без нито един `fail`).
- A test is evidence. Changing a test so the code passes destroys the evidence.

## Работен процес
- В началото на всяка задача прочети `docs/REQUIREMENTS.md`, за да знаеш докъде сме.
- След всяка завършена задача обнови статуса в `docs/REQUIREMENTS.md` и попълни колоните „Къде“ и „Проверка“.
- Отбелязвай `[x]` само ако изискването е проверено (тест или ръчна проверка), а не само написано.
- Добави запис в `AGENT_LOG.md` по шаблона в коментара на файла (най-новият най-отдолу):
  `## YYYY-MM-DD · <кратко заглавие>` с редове `- Goal:`, `- Delegated:`, `- Checkpoints:`, `- Went wrong:`, `- Changed by hand:`.
  Пиши честно какво се е объркало.
- В края на сесията потребителят дава данните от `/usage` (токени, време). Запиши ги като един ред в `USAGE.md`:
  `| YYYY-MM-DD | Claude Code | <input tokens> | <output tokens> | | <list-price cost> |`.
  Никога не измисляй и не оценявай числата сам. Ако липсват данни, включително цената, питай потребителя.

## Always ask before
- deleting files or folders
- editing a migration that has already run
- installing or removing dependencies
- pushing, tagging or changing CI
- anything that touches secrets or `.env`
- changing an authentication or authorization rule
- adding, renaming or removing an MCP tool
- changing a coverage threshold
- sending user data to a third-party model

## Never
- commit secrets, passwords, API keys or an OAuth client secret
- weaken or delete a test to make it pass
- lower a coverage threshold or switch off a CI job to make the build green
- add an MCP tool that reaches past the service layer
- log a prompt that contains somebody's personal data
