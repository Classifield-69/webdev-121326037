# План на разработката — Клубни събития

Тема: Клубни събития (Вариант А). Роли: организатор и член. Функция с модел: текстовият вариант (от едноредово описание се правят заглавие, резюме и тагове) чрез Gemini API.
Номерата на изискванията са от `docs/REQUIREMENTS.md`. Критериите за приемане (AC-N) се пишат от автора в `SPEC.md`. Фазите от 1 нататък започват едва след като `SPEC.md` е готов и одобрен.

## Решения, взети досега

| Решение | Избор | Причина |
|---|---|---|
| Сървър | Node.js 22 + Express 5 | Така е в шаблона и в примерите на упражненията; CI вече е настроен за Node |
| База | PostgreSQL (Neon, Frankfurt), драйвер `pg`, без ORM | Упр. 4 изисква Postgres; суровият SQL в `src/data/` се обяснява лесно на защитата |
| Миграции | Номерирани SQL файлове `migrations/NNN_*.sql` + `scripts/migrate.js` с таблица `schema_migrations` | Изискване 4; приложена миграция не се редактира |
| Интерфейс | Статичен HTML/CSS/JS (ES модули) от `public/`, без build стъпка | Най-малко зависимости; всеки ред може да се обясни |
| Тестове | `node:test` + вграденото покритие; PGlite (Postgres в процеса) за тестовата база | Не се налага промяна на CI |
| Модел | Gemini (`MODEL_NAME`, ключ `GEMINI_API_KEY`) през REST с вградения `fetch` | Безплатен ключ от AI Studio, JSON изход по схема |
| MCP | `read_poster` от темата се заменя с `draft_event` | Проектът прави текстовия вариант, не образния; отклонението се записва в `SPEC.md` |
| MCP достъп до данните | Инструментите импортират `src/services/` (вариант B), а не викат HTTP API-то | Изискване 19 се изпълнява буквално (същата функция), изискване 20 — без нов Bearer вход в API-то; тестове с PGlite без мрежа. Отхвърлен: HTTP клиент (вариант A) — изисква промяна на auth правило и покрива 19 само косвено. Решение на автора, 2026-11-30 |
| Фаза C (2026-12-01) | `MODEL_NAME` по подразбиране gemini-2.5-flash, `thinkingBudget: 0`, ключ в `x-goog-api-key`, тагове като `enum` в схемата; `MCP_TOKEN` от `npm run mcp-token -- <имейл>` (`authService.login`, 7 дни, обикновена сесия; за акаунт само с Google — `sid` от DevTools); `npm run mcp` зарежда `.env`, връзката с базата е лениво; регистрация в Claude Code с `.mcp.json` (`.vscode`/`.gemini` без `env`, иначе празна стойност от редактора бие `.env`); резервното резюме се реже до 280 знака на граница на дума; `POST /api/events/draft` → 200 `{ draft, source }`, 400/401/403; MCP описание до 300 знака; агентът не вика модела | Решения на автора т. 1–8, 2026-12-01; SPEC: Goals „чрез Gemini“, Logs, Third party, AC-19 |
| MCP лог в stderr | Само `method` и `id` на заявката; без аргументи | Текстът на `draft_event` не напуска процеса; съвпада с AGENTS.md. Решение на автора, 2026-11-30 (отменя предишното). Промяната в `mcp-server/server.js` я прави агентът във Фаза C по изрично възлагане на автора |
| Покритие | Два гейта: 100% за `src/services/**` (редове, функции, разклонения) и ≥ 80% за `src/**` (редове, разклонения); `npm run coverage` пуска и двата | Както в `checks/ex4.mjs`, `AGENTS.md` и CI. Решение на автора, 2026-11-30 |
| Хеш на сесийния токен | SHA-256 в hex на 32 случайни байта; без HMAC; SESSION_SECRET махнат от `.env.example` | 256 бита ентропия не се налучкват и без тайна; без нова тайна за сървъра и MCP; смяна на тайна не обезсилва всички сесии. Решение на автора, 2026-11-30 |
| Пароли | scrypt (`node:crypto`), N=2¹⁵, r=8, p=1, сол 16 B, ключ 64 B, `maxmem` 64 MiB; запис `scrypt$N$r$p$<сол>$<хеш>`; 10–200 знака | По-силно от N=2¹⁴ по подразбиране; 2¹⁷ иска 128 MiB на вход при 512 MB в Render Free; параметрите в записа позволяват вдигане на N. Решение на автора, 2026-11-30 |
| Сесия и вход | 7 дни без удължаване; регистрацията вписва; бисквитка `sid` HttpOnly, SameSite=Lax, Path=/, Secure в продукция; изходът трие реда в `sessions` (204 и без сесия); неуспешен вход — едно изречение 401 и scrypt срещу фалшив хеш; POST/PUT/PATCH под `/api` само с `application/json` (415) вместо CSRF токен; собствен парсер на бисквитки | Решение на автора, 2026-11-30 (т. 3–12 от предложението за A2). Ограничаване на опитите за вход — известна празнина за READINESS.md |
| Ред на фазите | Оставащите фази 3–10 са обединени в A–E; разгръщането е преместено напред | Сервизите имат нужда от потребител (403/роли), Google OAuth — от стабилния адрес в Render; срокът е 18.12. Решение на автора, 2026-11-30 |
| Разгръщане (B1) | Render Free, Docker (`node:22-alpine`), Frankfurt, услуга `webdev-121326037`; при старт `migrate` → `seed` → `exec node src/server.js`; `NODE_ENV=production` в `Dockerfile`; health check `/health`; Auto-Deploy „After CI Checks Pass“; `.dockerignore` като allowlist | Render Free няма pre-deploy команда; провалена миграция спира старта; `exec` пуска SIGTERM до node. Решение на автора, 2026-11-30 |
| База в продукция (B1) | Neon клон `production` (директен адрес, без `-pooler`, `sslmode=verify-full`); клон `test` само за `npm run test:pg`; `pool.on('error')` пише в лога, вместо да срине процеса | Neon заспива и затваря неактивните връзки; без слушател `pg` хвърля необработена грешка. Решение на автора, 2026-11-30 |
| Google вход (B2) | `src/auth/google.js` (клиент, `fetch`) + `authService.signInWithGoogle` (правила) + route-ове в `src/routes/auth.js`; ID token от token endpoint по TLS: проверка на `iss`/`aud`/`exp`/`email_verified` без подпис (OIDC Core 3.1.3.7), без нов пакет; `state` + PKCE S256 в бисквитка за 10 мин; без `GOOGLE_*` → 503, само единият → ConfigError; redirect URI = `PUBLIC_BASE_URL` + `/api/auth/google/callback`; след вход `/`, при грешка `/?auth_error=<код>` до Фаза D | Решение на автора, 2026-11-30 (т. 11–19 от предложението за B) |
| Червен гейт (B3) и тайни (B4) | B3: правило в сервиз без тест → червен `coverage` в `main` → тест → зелено; Render не разгръща червения commit; праговете и CI не се пипат. B4: gitleaks през Docker + търсене на стойностите от `.env` в `git log -p --all` (само имена и брой); ръчна проверка, че данните оцеляват след redeploy | Решение на автора, 2026-11-30 (т. 20–25) |

Зависимости, за които ще питам преди инсталиране: `express`, `pg`; за разработка — `@electric-sql/pglite`.

## Фази

Срок: 18.12.2026. Във всяка фаза: тестът с AC в заглавието е преди кода; всяка подстъпка (A1, A2, …) е отделен commit, след който агентът спира за преглед.

| # | Фаза | Упр. | Кой пише | Съдържание (commits) | Изисквания | Сесии |
|---|---|---|---|---|---|---|
| 0 | MCP сървър от Упр. 1 | 1 | Авторът | ✔ готово: `mcp-server/server.js` (stdio JSON-RPC), `find_lecture` + собствен инструмент, 12/12 на `check.mjs` | 17 (основа) | — |
| 1 | Стек и скелет | 2 | Агентът | ✔ готово: `src/app.js`, `src/server.js`, `src/config.js`, `public/`, `AGENTS.md`, `.env.example` | 1, 3, 6, 27 | — |
| 2 | База и миграции | 2–3 | Агентът | ✔ готово: миграции 001–004, `src/data/db.js`, `migrate.js`, `seed.js` | 2, 4 | — |
| A | Сервизи, REST, локален вход | 2–3 | Агентът | **A1** `src/services/errors.js` + скриптове `coverage:services` (100% редове/функции/разклонения), `coverage:all` (80% редове/разклонения), `coverage` (двата) + Traceability за AC-1…18 · **A2** `authService` (scrypt, сесии с хеширан токен в `sid`), `/api/auth/*`, middleware за сесията дава само 401 (`req.user`, `requireUser`); 403 идва от сервизите (изискване 10) (AC-1, 3, 4) · **A3** `clubService`, `eventService`: списък, създаване, редакция (AC-2, 12, 18) · **A4** `registrationService` в транзакция с `SELECT … FOR UPDATE` (AC-6…11; AC-8 с две `pg` връзки срещу Neon клон `test`) | 2, 3, 7, 10, 29; тема (роли, капацитет, записване, пълно събитие) | 2 |
| B | Разгръщане + Google | 4 | Агентът; акаунтите и тайните — авторът | **B1** `Dockerfile` (`node:22-alpine`), `.dockerignore`, Render Free (Frankfurt, миграции при старт), Auto-Deploy „After CI Checks Pass“, `course.json` `liveUrl` · **B2** Google OAuth в `src/auth/google.js` (не в `src/routes/` заради `checks/ex3.mjs`), свързване само при `email_verified=true` (AC-5) · **B3** умишлено счупен гейт → червен CI → поправка · **B4** търсене на тайни в историята; данните оцеляват след redeploy | 5, 6, 8, 9 | 1 |
| C | Модел + MCP | 3 | Агентът; протоколният код — авторът (с изключение на лога, виж „Решения“) | ✔ готово 2026-12-01 (без истинско извикване на модела и без ръчна проверка от Claude Code — авторът). **C1** детерминистичен fallback · **C2** `src/model/geminiClient.js` (`AbortSignal.timeout`, JSON схема), `draftService` проверява срещу `tags`; тестове с фалшив клиент и капан за `fetch`; **питам преди първото реално извикване** · **C3** `POST /api/events/draft` · **C4** `mcp-server/tools.js` → `src/services/`, `findSessionByToken`, ленива връзка, stderr само `method`/`id` (AC-13, 14) | 11–20; тема (модел, MCP) | 2 |
| D | Интерфейс | 3–4 | Агентът | `tokens.css` (светла/тъмна тема), 5 екрана, `api.js`, `state.js` (четирите състояния), `aria-live`, `:focus-visible`, цели ≥ 44 px, „Моделът мисли…“; `docs/UI.md` и снимки (AC-6 без презареждане, AC-15…17) | 21–26 | 2 |
| E | Финал и защита | 5 | Авторът, агентът помага | `READINESS.md`, `node checks/ex3.mjs`/`ex5.mjs`/`project.mjs`, `REVIEW.md`, `test(Rn)`/`fix(Rn)`, `DEFENSE.md` | 27, 28, 30 | 1 |

Тестове и покритие (бившата Фаза 8) не са отделна фаза: гейтът работи от A1, а Traceability се попълва след всеки commit.

## Маршрути за Фаза A (договор между REST, UI и MCP)
| Метод и път | Сервиз | MCP инструмент | Кой | AC |
|---|---|---|---|---|
| `GET /api/events?club_id=&limit=` | `eventService.listUpcoming(user, {clubId, limit})` | `upcoming_events` | вписан | AC-2 |
| `GET /api/events/:id` | `eventService.get(user, eventId)` | — | вписан | — (формата за редакция) |
| `GET /api/me/registrations` | `registrationService.listMine(user)` | `my_registrations` | вписан | AC-14 |
| `POST /api/events/:id/registrations` | `registrationService.register(user, eventId)` | `register` | член на клуба | AC-6…10, AC-13 |
| `DELETE /api/events/:id/registrations/me` | `registrationService.cancel(user, eventId)` | `cancel_registration` | записаният | AC-11 |
| `POST /api/events` | `eventService.create(user, clubId, data)` | — | организатор на клуба | AC-12 |
| `PATCH /api/events/:id` | `eventService.update(user, eventId, data)` | — | организатор на клуба на събитието | AC-18 |
| `GET /api/clubs` | `clubService.list(user)` | — | вписан | — |
| `POST /api/clubs/:id/members` | `clubService.join(user, clubId)` | — | вписан | — (нужно за AC-6/10) |
| `POST /api/events/draft` | `draftService.draft(user, text)` | `draft_event` | организатор на поне един клуб | AC-19 |

- Тяло на грешка: `{ "error": "<изречение>" }`, без stack trace; MCP показва същото изречение (AC-13).
- Отговорите са с обвивка: `{ events }`, `{ event }`, `{ clubs }`, `{ club }`.
- Събитие в отговор: `id, club_id, club_name, title, summary, starts_at` (ISO, UTC), `place, tags` (имена), `capacity, free_seats, is_registered`; `GET /:id`, `POST` и `PATCH` добавят `description`. `free_seats` и `is_registered` се смятат в SQL (`src/data/events.js`), т. 7.
- Списъкът е винаги само с предстоящите (`starts_at > now`); `upcoming=1` се приема и се игнорира. `limit` 1–50, по подразбиране 50.
- `:id` и числата от query се превръщат в route-а (`src/routes/params.js`): само цифри, иначе NaN. Отказът (404/400) с изречение е в сервиза, защото MCP го вика без route.
- Правила A3/A4 (решения на автора, 2026-11-30): `starts_at` в ISO 8601 със зона и в бъдещето; тагове — до 5 имена от `tags`; правата преди валидацията; започнало събитие не се редактира (409) и от него не се отписва (409); отписване без записване — 404; ред на проверките при записване 404 → 403 → започнало → вече записан → пълно; организаторът също може да се запише.
- Организатор: `npm run make-organizer -- <имейл> "<клуб>"` (`scripts/make-organizer.js`, `src/data/memberships.js` → `makeOrganizer`).
- **Тест за последното място (AC-8) с две връзки** — ✔ направен: `test/services/registrationService.pg.test.js`, `npm run test:pg` (`TEST_DATABASE_URL` от `.env`; отказва, ако съвпада с `DATABASE_URL`; трие своите редове). Без `FOR UPDATE` пада (2 записани на 1 място). PGlite има една връзка и сериализира транзакциите, затова тест с две „едновременни“ заявки там минава винаги и нищо не доказва. Истинският тест пуска две отделни връзки `pg` срещу реален Postgres (отделен Neon клон `test`, създаден от автора; `TEST_DATABASE_URL` само в `.env`), всяка с `BEGIN; SELECT … FOR UPDATE`. Очаква точно един 201, един 409 и брой редове ≤ capacity. Без `TEST_DATABASE_URL` тестът се пропуска (`skip`) с ясно съобщение, така CI не зависи от мрежа. Схемата сама не пази capacity: CHECK вижда само един ред.

## Задачи за Фаза C от ревюто на `mcp-server/server.js` (2026-11-30)
До Фаза C петте проектни инструмента остават в `server.js` като HTTP клиент (`api()`); протоколният код не се мести.
- [x] Преместване на `upcoming_events`, `my_registrations`, `register`, `cancel_registration`, `draft_event` в `mcp-server/tools.js`; всеки вика функция от `src/services/` (същата като route-а). `server.js` пази само протокола и инструментите от Упр. 1.
- [x] Махане на `api()`, `fetch`, `APP_URL` и `MCP_TIMEOUT_MS`. С това отпадат т. 2 от ревюто (Bearer заглавка, която API-то не приема) и т. 10 (токен по `http://` към външен хост).
- [x] `authService.findSessionByToken(token)` — същата функция, която ползва cookie middleware-ът; MCP сървърът действа като потребителя на `MCP_TOKEN`.
- [x] Липсващ, невалиден или изтекъл токен → `isError: true` с текст „Невалиден MCP токен.“ (AC-14, т. 4 от ревюто).
- [x] Свободните места идват готови от сервиза (`free_seats`); MCP и UI само ги показват (т. 7 от ревюто, AC-2).
- [x] `draft_event` проверява ролята така, както е решено в колоната „Who may call it“ в `SPEC.md` (т. 8 от ревюто; решава авторът).
- [x] Ленива връзка с базата, за да минава CI conformance без `DATABASE_URL`.
- [x] `MAX_DB_INT` в MCP трябва да съвпада с типа на `id` от миграциите (сега `integer`); същата граница се проверява и в route-а/сервиза — MCP проверката е само първа линия.
- [x] stderr логът в `server.js` пише само `method` и `id` на заявката, без аргументи (т. 5 от ревюто; решение на автора, прави го агентът).
- [x] Тестове с AC-13 и AC-14 в заглавието (PGlite, без мрежа).

## Задачи за Фаза E (преди защитата)
- [ ] Google Auth Platform → Audience: публикуване „In production“. В режим Testing влизат само добавените test users, тоест на защитата никой друг не може да влезе с Google.
- [x] GitHub → Settings → Code security: Secret scanning и Push protection — repo-то е публично и двете са Enabled (B4, 2026-12-01, проверено от автора).

## Известни бележки
- **Фалшиво зелено в `checks/ex3.mjs`.** Проверката „the model feature is built“ търси имена на доставчици (`googleapis` и др.) в кода. `src/auth/google.js` (B2) съдържа адреса на Google за токени и затова минава за „файл с модел“, преди моделът (Фаза C) да съществува. Проверката „извън HTTP слоя“ не се заблуждава, защото файлът не е в `routes/`. Истинското доказателство за модела е `src/model/geminiClient.js` и тестовете му, не тази проверка. Решение на автора, 2026-11-30: приема се и се записва, без обход. Потвърдено 2026-12-01: в чисто копие без B2 `checks/ex3.mjs` дава 12/18 и четирите проверки за модела (built, outside HTTP, timeout, fallback) са червени; с B2 — 16/18 и четирите са зелени само заради `src/auth/google.js`. След Фаза C (2026-12-01) четирите проверки минават и заради `src/model/geminiClient.js`. Нова бележка: проверката брои и тестовете в `test/routes/` — тест на маршрута, който импортира `src/model/geminiClient` или назовава адреса на Gemini, я прави червена; затова тестът с истинския клиент е в `test/model/fromConfig.test.js`.

- **Покритието на разклонения не вижда операндите на `||`/`&&`.** В B3 правило, добавено като още едно условие в съществуващ `if (a || b || c)`, остави гейта на 100% без тест. Чак като отделен `if` гейтът падна. Затова правило със собствен отказ се пише като отделен `if`, а „100% разклонения“ не значи, че е проверено всяко условие.

## Начин на работа във всяка фаза
- Преди фазата: прочитам `docs/REQUIREMENTS.md` и съответните AC в `SPEC.md`.
- Докато пиша код, обяснявам накратко всяко решение (какво, защо, какво отхвърлих), за да може авторът да обясни всеки ред на защитата.
- Малки стъпки, `npm test` между тях; commit само с разрешение, push само с изрично питане.
- След фазата: статус и колоните „Къде“/„Проверка“ в `docs/REQUIREMENTS.md` (`[x]` само при проверено), запис в `AGENT_LOG.md`, ред в `USAGE.md` с числата от `/usage`, дадени от автора.

## Отворени въпроси
- ~~**Текст за SPEC.md преди Фаза C.**~~ Решено 2026-11-30: „The model feature“, таблицата с MCP инструменти, Project option и Spec vs result са в SPEC.md. Решения на автора за Фаза C: `draft_event` — организатор на поне един клуб; описание до 300 знака; таймаут 10 s; резервна чернова — заглавие от първите думи, резюме = описанието, тагове по ключови думи от `tags`.
- **Ръчни критерии.** 380/768/1280 px и навигацията с клавиатура се проверяват в браузъра; автоматичен тест би изисквал Playwright (нова зависимост и промяна в CI — и двете изискват питане).
