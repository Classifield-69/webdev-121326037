# Изисквания за курсовия проект — чеклист

Източник: https://webdev-course.tu-sofia.workers.dev/bg/guides/project/
Тема: Клубни събития (Вариант А)
Срок: защитите приключват до **18.12.2026**. Допускане само при изпълнени **всички 30**.

## Тема: Клубни събития (по описанието на курса)

**Роли:** организатори създават и редактират събития; членове разглеждат събития, записват се и се отписват.

**Основен сценарий:** студентски клуб публикува събития с ограничен брой места. Членовете се записват и отписват; пълно събитие не приема повече записвания.

**Обекти:** users, clubs, events, registrations. Registrations е връзката много-към-много между users и events.

**Функция с модел (една от двете):**
- **Образ:** организаторът качва плакат, приложението чете заглавие, дата и място и попълва формата за събитие, която организаторът коригира. Нищо не се записва без потвърждение. Дата, която не може да се прочете, остава празна, а не се отгатва.
- **Текст (алтернатива):** от едноредово описание се правят заглавие, резюме и тагове.

**MCP инструменти:** `upcoming_events`, `my_registrations`, `register`, `cancel_registration`, `read_poster`.

**Специфични правила:** няма допълнителни критерии за темата — общите 30 изисквания важат изцяло.

### Чеклист на темата
| Изискване на темата | Статус | Къде | Проверка |
|---|---|---|---|
| Роли организатор / член с правилни права | [x] | `migrations/002_clubs_memberships.sql`, `src/services/eventService.js`, `src/services/registrationService.js`, `src/services/clubService.js`, `scripts/make-organizer.js` | AC-12 и AC-18 (само организатор създава/редактира, 403 за член и за организатор на друг клуб), AC-10 (само член се записва); `test/data/memberships.test.js` (make-organizer); мутации: махната проверка за роля → тестовете падат |
| Събития с ограничен брой места | [x] | `migrations/003_tags_events.sql`, `src/services/eventService.js`, `src/services/registrationService.js` | capacity 1–1000 (AC-12, `schema-clubs-events.test.js`); капацитет под записаните → 409 (AC-18; във формата на живия адрес — отказ при полето, авторът, 2026-12-01); пълно → 409 (AC-7); AC-8 с две `pg` връзки срещу Neon `test` (`npm run test:pg`) |
| Записване и отписване от събитие | [x] | `src/services/registrationService.js`, `src/routes/events.js`, `src/routes/me.js`, `public/events.html`, `public/my.html`, `public/js/events.js`, `public/js/my.js`, `public/js/cards.js` | API: AC-6, AC-11 в `test/services/registrationService.test.js` и `test/routes/registrations.test.js`; UI: `test/public/cards.test.js` (AC-6 през `api.js` срещу приложението, AC-11); в Chrome (2026-12-01) „Запиши ме“ с Enter → „5 от 5“ става „4 от 5“ без презареждане, отписване в `my.html` маха картата; на живия адрес записване от втори акаунт работи (авторът, 2026-12-01) |
| Пълно събитие отказва записване (с четимо съобщение) | [x] | `src/services/registrationService.js`, `public/js/card-view.js` | AC-7: 409 „Събитието е пълно.“ без нов ред; AC-8 при надпревара (`npm run test:pg`); в UI пълното събитие има неактивен „Няма свободни места“, а 409 при надпревара се показва в картата с `role="alert"` (AC-17, `test/public/api.test.js`) |
| Registrations като много-към-много users ↔ events | [x] | `migrations/004_registrations.sql`, `src/data/registrations.js`, `src/services/registrationService.js` | PK (user_id, event_id); AC-6/8/11; 23505 → 409 „Вече си записан…“ |
| Функция с модел (плакат или текст) по описанието горе | [~] | `src/model/geminiClient.js`, `src/services/draftService.js`, `src/services/draftFallback.js`, `POST /api/events/draft` | Текстовият вариант: API и MCP — AC-19 (фалшив клиент); „Предложи чернова“ в `event-form.html` (`public/js/event-form.js`, `test/public/event-rules.test.js`; в Chrome — мисли, предложение, без модела, провал, docs/UI.md); на живия адрес моделът още не е потвърден: `gemini-2.5-flash` връща HTTP 404 и черновата е резервната (авторът, 2026-12-01; по-ранният запис „черновата е от модела“ беше грешен). В кода (2026-12-01): `gemini-3.5-flash-lite` по подразбиране и `thinkingLevel: "low"` — проба с истинския Gemini (авторът): 200, черновата минава правилата. Остава: deploy, `MODEL_NAME` в Render и чернова на живия адрес — READINESS.md §7 т. 1 |
| MCP: upcoming_events, my_registrations, register, cancel_registration, read_poster | [x] | `mcp-server/tools.js`; `read_poster` е заменен с `draft_event` (SPEC.md Project option) | AC-13, AC-14 в `test/mcp/tools.test.js` и `test/mcp/server.test.js`; `check.mjs` 12/12. Ръчно от Claude Code с истински токен — предстои (авторът, Фаза E) |

---

# Общи изисквания (всичките 30 са задължителни)

Статус: `[ ]` не е започнато · `[~]` в процес · `[x]` готово и проверено
„Къде“ = файл(ове), където е реализирано. „Проверка“ = тест (AC-номер) или как е проверено.

## Приложение и данни
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 1 | Сървър, интерфейс и релационна БД в едно публично GitHub repo | [x] | `src/server.js`, `src/app.js`, `public/`, `migrations/` | `test/app.test.js`, `test/server.test.js`; repo-то е публично — анонимен GitHub API дава `visibility: public` (B4, 2026-12-01; Secret scanning иска публично repo — Enabled, авторът) |
| 2 | Поне 3 обекта и поне 1 връзка много-към-много (User, Club, Event; членство, участие) | [x] | `migrations/001–004`, `src/data/`, `src/routes/clubs.js`, `src/routes/events.js` | `test/data/schema-*.test.js`; членство: `test/services/clubService.test.js`; участие: AC-6…11 |
| 3 | REST API между интерфейса и сървъра | [x] | `src/app.js`, `src/middleware/`, `src/routes/` (`auth.js`, `clubs.js`, `events.js`, `me.js`, `tags.js`), `public/js/api.js` (единственото място с `fetch` в интерфейса) | `test/app.test.js` (JSON 404/400/413); `test/routes/auth.test.js` (`/api/auth/*`, 415 без JSON); `test/routes/events.test.js`, `clubs.test.js`, `registrations.test.js`, `drafts.test.js`, `tags.test.js`; `test/public/api.test.js` — клиентът на интерфейса срещу истинското приложение |
| 4 | Всяка промяна на схемата е номерирана миграция | [x] | `migrations/`, `src/data/migrate.js`, `scripts/migrate.js` | `test/data/migrate.test.js` (ред, идемпотентност, rollback, checksum, имена) |
| 5 | Разгърнато на публичен адрес, работи в деня на защитата | [x] | `Dockerfile`, `.dockerignore`, `course.json` (`liveUrl` = https://webdev-121326037.onrender.com); Render Free (Docker, Frankfurt, Auto-Deploy след зелен CI), Neon клон `production` | `node checks/ex4.mjs` (2026-11-30): `/health` → 200, страница с `<title>Клубни събития</title>`, https; логът в Render: миграции → seed → „Слуша на…“ (по думите на автора); локално `docker run` срещу Neon `dev`: старт, вход до базата (401), SIGTERM → код 0, недостъпна база → код 1. Данните оцеляват след redeploy (B4, 2026-12-01): потребител, регистриран на живия адрес преди deploy-а от B3, влиза със същата парола след него (200, същото id; `sid` е Secure). Фаза E (2026-12-01, агентът): `checks/ex4.mjs` — `/health` 200 (27 s след сън), истински `<title>`; `http://` → 301 към `https://`; пет единични заявки с грешен вход → 400/401/404/415 с изречение (READINESS.md §3). В деня на защитата — пак `node checks/ex4.mjs` |
| 6 | Никаква тайна (API ключ, client secret, парола) в repo-то | [x] | `src/config.js`, `scripts/migrate.js`, `.gitignore`, `.dockerignore` (allowlist — `.env` не влиза в образа), `scripts/secrets-in-history.js` (`npm run secrets:history`) | DATABASE_URL само от средата (в Render — Environment); `test/config.test.js`, `test/server.test.js` (стойностите на DATABASE_URL и GOOGLE_* не попадат в съобщенията); `git ls-files` и `git log --all -- .env` — `.env` никога не е бил в git; `checks/ex4.mjs` „no .env is committed“ минава в чисто копие (локално пада, защото гледа диска). B4 (2026-12-01): gitleaks v8.21.2 (Docker, `--redact`) — 14 commit-а, „no leaks found“; `npm run secrets:history` (пуснат от автора) — 14 commit-а, нито една от 7-те стойности в `.env` (вкл. паролата в DATABASE_URL) не е в историята; GitHub Secret Protection и Push protection — Enabled (проверено от автора); `GOOGLE_CLIENT_SECRET` и `DATABASE_URL` на продукцията са само в Render → Environment. Фаза E (2026-12-01, агентът): `npm run secrets:history` — нито една от 7-те стойности не е в историята (изход 0; отчетът брои 21 commit-а вместо 19 — бележка в READINESS.md); `git log -p --all` по шаблоните от `checks/lib.mjs` и за адрес на Neon с парола — 0; `.env.example` допълнен с `TEST_DATABASE_URL` и `NODE_ENV` (без стойности). gitleaks не е пускан отново — Docker беше спрян |

## Вход и права
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 7 | Локален вход с имейл и парола; паролата е хеширана | [x] | `src/services/authService.js`, `src/services/passwords.js`, `src/routes/auth.js`, `src/data/users.js`, `src/data/sessions.js` | AC-1 в `test/services/authService.test.js` и `test/routes/auth.test.js` (scrypt хеш, паролата не е в нито една таблица); `test/services/passwords.test.js` |
| 8 | Вход през поне един социален доставчик (Google/GitHub/др.) | [x] | `src/auth/google.js`, `src/routes/auth.js` (`/api/auth/google`, `/callback`), `src/services/authService.js` (`signInWithGoogle`), `src/data/identities.js` | AC-5 в `test/services/authService.google.test.js` и `test/routes/auth.google.test.js` (фалшив клиент, без мрежа); `test/auth/google.test.js` (state, PKCE S256, iss/aud/exp, таймаут); ръчни мутации: без state, aud, iss, exp, PKCE или изтриване на g_oauth → тестовете падат. Ръчно (2026-12-01): локално срещу Neon `dev` и на https://webdev-121326037.onrender.com — вход с истински Google акаунт (test user), връщане на `/` без `auth_error`, `/api/auth/me` показва имейла и името |
| 9 | Двата входа водят до една сесия; един човек = един акаунт; свързване по имейл само при потвърден адрес от доставчика | [x] | `src/services/authService.js` (`startSession` е общ за двата входа), `migrations/001_users_identities_sessions.sql` (UNIQUE email, (provider, subject), (user_id, provider)) | AC-3; AC-5: свързване към локален акаунт само при `email_verified === true`, непотвърден имейл → нито акаунт, нито свързване; паролата работи и след свързване; надпревари 23505; мутация „без email_verified“ → 3 теста падат. Ръчно (2026-12-01): след вход с Google в Neon `dev` — 1 потребител без парола, 1 Google идентичност, 1 сесия на същия акаунт (само бройки); на живия адрес `/api/auth/me` връща същия потребител. Фаза D (авторът, 2026-12-01): вход с Google на живия адрес през новите адреси (`/events.html`, грешки → `/login.html?auth_error=…`) работи. Свързването към съществуващ локален акаунт е проверено само в тестовете |
| 10 | Потребителят променя/трие само своите данни; проверката е в сервизния слой, не в route handler-а | [x] | `src/middleware/session.js` (само 401), `src/services/eventService.js`, `src/services/registrationService.js` | изходът трие само собствената сесия (AC-4); редакция само от организатор на клуба — 403 от сервиза (AC-18), създаване (AC-12); отписване само на себе си (`/registrations/me`, AC-11); route-овете нямат проверки за права |

## Функция с модел
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 11 | Една функция с модел; изборът и причината са в SPEC.md | [x] | SPEC.md „The model feature“ (Model, Why Gemini, Input, Output, When it fails, Logs, Third party), Project option | `node checks/ex2.mjs` 32/32 (2026-12-01); причината (безплатен ключ, JSON по схема с `enum` за таговете, български, REST без SDK) и отхвърлените варианти (Claude/OpenAI, Ollama) са в SPEC.md, написани по одобрение на автора |
| 12 | Извикването на модела е извън HTTP слоя | [x] | `src/model/geminiClient.js` (единственият файл с доставчика) ← `src/services/draftService.js`; `src/routes/events.js` само вика `drafts.draft` | `checks/ex3.mjs` „the model call lives outside the HTTP layer“ — ok; в `src/routes/` няма име на доставчик |
| 13 | Таймаут и резервен вариант; работи без ключ, при спрял доставчик и при изчерпан лимит (429) | [x] | `src/model/geminiClient.js` (`AbortSignal.timeout`, 10 s за заглавките и тялото), `src/services/draftFallback.js`, `src/services/draftService.js` | AC-19: без ключ, таймаут (и спряло тяло), 429, HTTP грешка, мрежа, невалиден JSON → source fallback (`test/model/geminiClient.test.js`, `test/services/draftService.test.js`, `test/routes/drafts.test.js`, `test/model/fromConfig.test.js` с капан за `fetch`); мутация „без signal“ → 3 теста падат. На живия адрес резервният вариант е проверен неволно: `gemini-2.5-flash` връща HTTP 404, черновата е резервната, а формата и записът на събитието работят (авторът, 2026-12-01) — READINESS.md §7 т. 1 |
| 14 | Отговорът на модела се проверява, преди да се покаже | [x] | `src/services/draftService.js` (`checkOutput`) | AC-19: тагове само от `tags` (главни букви, повторения, най-много 5), заглавие до 120 и резюме до 280 знака, грешна форма → резервна чернова; мутации „без проверка срещу tags“ и „без лимит 5“ → тестовете падат |
| 15 | Тества се с фалшив клиент, без реално извикване | [x] | `createGeminiClient({ fetch })`, `createDraftService(db, { model })`, `createApp({ model })`, `startApp({ model })` | Всички тестове подават фалшив `fetch` или модел; единственият тест с истинския клиент от config подменя глобалния `fetch` и проверява, че нищо не излиза извън 127.0.0.1 |
| 16 | SPEC.md описва кои потребителски данни напускат приложението (вкл. логове) | [x] | SPEC.md „The model feature“ (Input, Logs, Third party) | Към доставчика отива само „Разрешени тагове + Описание“ (`test/model/geminiClient.test.js`); логът при отказ е без описанието (`test/services/draftService.test.js`); stderr на MCP е без аргументи и без токен (`test/mcp/server.test.js`) |

## MCP сървър
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 17 | Собствен MCP сървър над данните на проекта, развит от Упражнение 1 | [x] | `mcp-server/server.js` (протоколът от Упр. 1), `mcp-server/tools.js` (проектните инструменти), `.mcp.json` | `node mcp-server/check.mjs -- npm run --silent mcp` 12/12, с `.env` и без него (както в CI); `test/mcp/server.test.js` пуска истинския процес по stdio; `check.mjs` 12/12 и във Фаза E (2026-12-01). Ръчно от Claude Code с истински потребител и токен — предстои (авторът, Фаза E) |
| 18 | Поне 3 инструмента освен двата от Упр. 1; всеки с описание ≥ 20 знака | [x] | `mcp-server/tools.js`: upcoming_events, my_registrations, register, cancel_registration, draft_event | `test/mcp/tools.test.js` „всеки проектен инструмент има описание ≥ 20 знака…“; `check.mjs` „every tool has a real description“ |
| 19 | Всеки инструмент вика същата сервизна функция като съответния HTTP route | [x] | `mcp-server/tools.js` → `eventService.listUpcoming`, `registrationService.listMine`/`register`/`cancel`, `draftService.draft` (таблицата „Маршрути“ в docs/PLAN.md) | AC-13: HTTP и MCP върху една база дават едно и също изречение; `checks/ex3.mjs` „the MCP tools call the service layer“ — ok, в `mcp-server/` няма SQL; мутация „ServiceError не става ToolError“ → 5 теста падат |
| 20 | Сървърът действа като един потребител с обикновен сесиен токен, никога като администратор | [x] | `authService.findSessionByToken` (същата като за `sid`), `scripts/mcp-token.js` (`authService.login`) | AC-14: само своите записвания; липсващ, невалиден, изтекъл токен и токен след изход → „Невалиден MCP токен.“; няма админ колона, роля или инструмент; мутация „без проверка на токена“ → 3 теста падат |

## Интерфейс
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 21 | Цветове, отстояния, шрифтове и радиуси от дизайн токени | [x] | `public/css/tokens.css` (светла и тъмна тема), `public/css/app.css` | AC-15: `test/public/css.test.js` (литерален цвят, `font-family`, `margin`/`padding`/`gap`/`border-radius`/`font-size` извън токените, неопределени `var(--…)`, вграден стил в HTML/JS) |
| 22 | Работи при 380, 768 и 1280 px без хоризонтално превъртане | [x] | `public/css/app.css` (grid с `minmax(min(…, 100%), 1fr)`, пренасяне на менюто, `overflow-wrap`) | AC-16: `test/public-pages.test.js` (viewport, `lang`, `<title>`); headless Chrome (2026-12-01): 7 адреса × 3 ширини — `scrollWidth` = `innerWidth`, нищо не излиза вдясно; снимки в `docs/screenshots/`. Ръчно от автора на живия адрес (2026-12-01): 380/768/1280 без хоризонтално превъртане |
| 23 | Всеки екран: зареждане, празно, грешка, успех; грешката е четимо изречение | [x] | `public/js/state.js`, `public/js/api.js`, `public/js/form.js`, всички `public/*.html` | AC-17: `test/public/api.test.js`, `state.test.js`, `css.test.js` (`role="alert"` на всяка страница с грешка), `auth.test.js`, `event-rules.test.js`; в Chrome — скелет при бавна мрежа, празно в `my.html`, грешка офлайн, успех след записване; CLS ≤ 0,04; docs/UI.md със снимки |
| 24 | Основният сценарий работи само с клавиатура, с видим фокус | [x] | skip link, `:focus-visible` в `public/css/app.css`, фокусът след действие в `public/js/events.js`, `my.js`, `clubs.js`, `form.js` | `test/public/css.test.js` (`:focus-visible`, `outline` не е изключен); headless Chrome с клавишни събития: регистрация → записване → изход; редът с Tab и `outline: solid 3px` на всеки елемент (docs/UI.md). Ръчно само с клавиатура от автора на живия адрес (2026-12-01) — работи |
| 25 | Контраст на текста ≥ 4,5:1, измерен с назован инструмент | [x] | `public/css/tokens.css` | `test/public/contrast.test.js` — формулата на WCAG 2.x за 19 двойки в двете теми; най-нисък текст 5,39:1, рамки 3,77:1. WebAIM Contrast Checker (авторът, 2026-12-01): 5,38 / 5,74 / 7,41 / 6,16 (тъмна) — всички ≥ 4,5:1, разлика 0,01 от закръгляне |
| 26 | Функцията с модел показва, че работи, и показва, когато се е провалила | [x] | `public/event-form.html`, `public/js/event-form.js`, `public/js/event-rules.js` | `test/public/event-rules.test.js` (етикет „Предложение от модела“ / „Чернова без модела“, черновата сменя само 3 полета); в Chrome: „Моделът мисли…“ с фалшив бавен модел, fallback без `GEMINI_API_KEY`, офлайн → изречение до полето и формата работи (снимки в docs/UI.md). На живия адрес (авторът, 2026-12-01) черновата е резервната, защото моделът връща 404; етикетът „Чернова без модела“ на живо и „Предложение от модела“ с `gemini-3.5-flash-lite` — да се проверят след deploy |

## Документи
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 27 | SPEC.md и AGENTS.md в корена на repo-то, актуални | [x] | `SPEC.md` (вкл. AC-17 на автора, Traceability за AC-1…19, Spec vs result до Фаза D), `AGENTS.md` (Commands, Conventions, Layers вкл. `public/`, The model feature, The MCP server) | `node checks/ex2.mjs` 32/32 и `node checks/ex3.mjs` 18/18 (2026-12-01). Фаза E (2026-12-01): SPEC.md Architecture допълнен с рендирането по екрани (одобрено от автора), след което ex2 и ex3 са пуснати отново; READINESS.md и DEFENSE.md (чернова) в корена |

## Тестове
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 28 | Всеки критерий за приемане в SPEC.md има номер (AC-N); тестът го съдържа в заглавието си | [x] | `SPEC.md` (AC-1…19), `test/` | Traceability в SPEC.md има ред и тест за всеки от AC-1…19 (AC-8 с реален Postgres — `npm run test:pg`, в `npm test` е skip); `node checks/ex3.mjs` 18/18 (проследимостта минава) |
| 29 | ≥ 80% покритие (вкл. разклонения), измерено с една команда | [x] | `package.json` (`coverage`, `coverage:services`, `coverage:all`), `test/services/all-loaded.test.js` | `npm run coverage` → изход 0 (след B1: src/ 99.53% редове, 99.14% разклонения; services 100/100/100); `test/package-scripts.test.js` пази праговете; ръчно: сервиз без тестове и непокрит клон → изход 1. CI job `coverage` — зелен след push на B1 (по думите на автора, 2026-11-30). B3 (2026-12-01): commit с правило без тест → в CI червен само `coverage` (99.63% редове / 99.64% разклонения за services), Render не разгърна; commit с теста → зелено и deploy (по думите на автора; снимки при автора). Фаза E (2026-12-01): `npm run coverage` изход 0 — services 100/100/100, src 99.67% редове, 99.42% разклонения |

## Защита
| # | Изискване | Статус | Къде | Проверка |
|---|---|---|---|---|
| 30 | За всичко в repo-то мога да назова технологията, да обясня принципа и да отворя файла | [ ] | `DEFENSE.md` (чернова от агента, 2026-12-01), `READINESS.md` | Не е проверено: черновата трябва да се пренапише от автора със свои думи, последният раздел на DEFENSE.md е празен; проверява се на защитата |

## Практически бележки
- OAuth redirect адресите трябва да съвпадат точно; входът през доставчик — през стабилния адрес в Render, локално — с парола; OAuth клиентът остава в режим Testing (решение на автора, 2026-12-01): вход с Google само за добавените Test users, вход с имейл и парола — за всички (известен пропуск в READINESS.md).
- Render заспива след ~15 мин без активност; първото стартиране е бавно.
- Безплатният Render няма постоянен диск — данните са в Neon.
- Ключовете — в Codespaces secrets или настройките на хостинга, никога във файлове.
- Резервният вариант на модела се пише пръв; тестовете за правилата — първи.
