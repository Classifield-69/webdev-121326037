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
| MCP лог в stderr | Остава пълният входящ ред (`[mcp] <- <ред>`), включително аргументите на инструментите | За да се вижда при грешка какво е получил инструментът. Решение на автора, 2026-11-30, въпреки препоръката от ревюто (т. 5) да се логват само метод, id и инструмент. Последици: разминава се с AGENTS.md („Never: log a prompt that contains somebody's personal data“) — текстът на `draft_event` попада в stderr; изискване 16 изисква SPEC.md да го казва. Отворен въпрос за Фаза 5/6 |
| Покритие | Един гейт: ≥ 80% общо за `src/**` (редове и разклонения) | Решение на автора; виж „Отворени въпроси“ |

Зависимости, за които ще питам преди инсталиране: `express`, `pg`; за разработка — `@electric-sql/pglite`.

## Фази

| # | Фаза | Упр. | Кой пише | Съдържание | Изисквания |
|---|---|---|---|---|---|
| 0 | MCP сървър от Упр. 1 | 1 | **Авторът.** Агентът само обяснява и преглежда | `mcp-server/server.js` (stdio JSON-RPC: `initialize`, `tools/list`, `tools/call`, грешки `-32601`/`-32602`), `find_lecture` + собствен инструмент, `package.json` със скрипт `mcp`, 12/12 на `mcp-server/check.mjs`, README секции | 17 (основа) |
| 1 | Стек и скелет | 2 | Агентът, след одобрен SPEC | `package.json` скриптове (`start`, `test`, `coverage`, `migrate`, `seed`), `src/app.js`, `src/server.js`, `src/config.js` (спира с ясно съобщение при липсващ `DATABASE_URL`/`SESSION_SECRET`), статичен `public/`, попълване на `AGENTS.md` (Commands, Conventions, Layers), `.env.example` | 1, 3, 6, 27 |
| 2 | База и миграции | 2–3 | Агентът | Миграции: `users`, `identities`, `sessions`; `clubs`, `club_memberships` (m2m с роля `organizer`/`member`); `tags`, `events` (капацитет с CHECK), `event_tags`; `registrations` (PK `(user_id, event_id)`, ON DELETE CASCADE). `src/data/db.js` с `query`/`tx` (pg в продукция, PGlite в тестове). Seed с клубове, организатор и член | 2, 4, тема (m2m registrations) |
| 3 | Сервизи и REST | 2–3 | Агентът | `src/services/errors.js` (класове грешки), `eventService`, `registrationService`, `clubService`; репозитории в `src/data/`; маршрути под `/api` (събития, записване/отписване, моите записвания, присъединяване към клуб); middleware за грешки (изречение, без stack trace; 400/404/500); `GET /health`. Тестовете за правилата се пишат първи; правилото „пълно събитие“ е в транзакция с `SELECT … FOR UPDATE` | 2, 3, 10, тема (роли, капацитет, записване/отписване, пълно събитие) |
| 4 | Вход | 2–3 | Агентът | `authService`: scrypt хеш, сесии с хеширан токен в бисквитка `sid` (HttpOnly, SameSite=Lax, Secure); register/login/logout/me; middleware 401 vs 403; Google OAuth в `src/auth/google.js` (не в `src/routes/`, защото `checks/ex3.mjs` брои `googleapis` като доставчик на модел); свързване по имейл само при `email_verified=true` | 7, 8, 9, 10 |
| 5 | Функция с модел | 3 | Агентът | Първо детерминистичният fallback; после `src/model/geminiClient.js` (единственият файл с доставчика, `AbortSignal.timeout`, JSON схема); `draftService` валидира отговора срещу таблица `tags` и границите на полетата; `POST /api/events/draft`; нищо не се записва без потвърждение. Тестове с фалшив клиент (добър отговор, безсмислен отговор, без отговор, 429, таймаут) и капан за `fetch`. Логът не съдържа текста на заявката. **Питам преди първото реално извикване** (данни към трета страна) | 11, 12, 13, 14, 15, 16, тема (модел) |
| 6 | MCP сървър над проекта | 3 | Агентът пренасочва инструментите; протоколният код остава на автора | `mcp-server/tools.js`: `upcoming_events`, `my_registrations`, `register`, `cancel_registration`, `draft_event` → същите функции от `src/services/`; `MCP_TOKEN` е обикновен сесиен токен, проверен от `authService`; ленива връзка с базата, за да минава CI conformance без `DATABASE_URL`; `scripts/create-mcp-token.js`. Всеки нов инструмент — с питане и ред в `SPEC.md` | 17, 18, 19, 20, тема (MCP) |
| 7 | Интерфейс | 3–4 | Агентът | `public/css/tokens.css` (светла и тъмна тема), екрани: вход/регистрация, предстоящи събития, моите записвания, клубове, редактор на събитие за организатори; `public/js/api.js`, `public/js/state.js` (четирите състояния като чисти функции, които се тестват); `aria-live`, `:focus-visible`, етикети, цели ≥ 44 px; индикатор „Моделът мисли…“ и съобщение при провал; попълване на `docs/UI.md` и снимки в `docs/ui/` | 21, 22, 23, 24, 25, 26 |
| 8 | Тестове и покритие | 3–4 | Агентът | Скрипт `coverage` с гейт ≥ 80% общо; умишлено счупен гейт → червен CI → поправка; всеки AC от `SPEC.md` в заглавие на тест; таблица Traceability; `node checks/ex3.mjs` без непокрити критерии | 15, 28, 29 |
| 9 | Разгръщане | 4 | Агентът; акаунтите и тайните — авторът | `Dockerfile` (`node:22-alpine`) и `.dockerignore`; Neon; Render Free (Docker, Frankfurt, миграции при старт); Auto-Deploy „After CI Checks Pass“; Google redirect URI за Render; променливи в Render; `course.json` `liveUrl`; `READINESS.md` (9 секции); търсене на тайни в историята; проверка, че данните оцеляват след redeploy | 5, 6, 8 (на живо) |
| 10 | Преглед и защита | 5 | Авторът, агентът помага | `REVIEW.md`, `test(Rn)`/`fix(Rn)` за находките, `DEFENSE.md`, `node checks/ex5.mjs`, `node checks/project.mjs` | 27, 30 |

## Маршрути за Фаза 3 (договор между REST, UI и MCP)
| Метод и път | Сервиз | MCP инструмент | Кой | AC |
|---|---|---|---|---|
| `GET /api/events?upcoming=1&club_id=&limit=` | `eventService.listUpcoming(user, {clubId, limit})` | `upcoming_events` | вписан | AC-2 |
| `GET /api/me/registrations` | `registrationService.listMine(user)` | `my_registrations` | вписан | AC-14 |
| `POST /api/events/:id/registrations` | `registrationService.register(user, eventId)` | `register` | член на клуба | AC-6…10, AC-13 |
| `DELETE /api/events/:id/registrations/me` | `registrationService.cancel(user, eventId)` | `cancel_registration` | записаният | AC-11 |
| `POST /api/events/draft` | `draftService.draft(user, text)` | `draft_event` | решава авторът в SPEC | — |

- Тяло на грешка: `{ "error": "<изречение>" }`, без stack trace; MCP показва същото изречение (AC-13).
- Събитие в отговор: `id, title, starts_at, place, club_name, capacity, free_seats` (`free_seats` се смята в сервиза, т. 7).
- `:id` се валидира като цяло положително число в route-а, за да не се смеси `/api/events/draft` с бъдещ `GET /api/events/:id`.
- **Тест за последното място (AC-8) с две връзки.** PGlite има една връзка и сериализира транзакциите, затова тест с две „едновременни“ заявки там минава винаги и нищо не доказва. Истинският тест пуска две отделни връзки `pg` срещу реален Postgres (Neon клон `dev`, `TEST_DATABASE_URL` само в `.env`), всяка с `BEGIN; SELECT … FOR UPDATE`. Очаква точно един 201, един 409 и брой редове ≤ capacity. Без `TEST_DATABASE_URL` тестът се пропуска (`skip`) с ясно съобщение, така CI не зависи от мрежа. Схемата сама не пази capacity: CHECK вижда само един ред.

## Задачи за Фаза 6 от ревюто на `mcp-server/server.js` (2026-11-30)
До Фаза 6 петте проектни инструмента остават в `server.js` като HTTP клиент (`api()`); протоколният код не се мести.
- [ ] Преместване на `upcoming_events`, `my_registrations`, `register`, `cancel_registration`, `draft_event` в `mcp-server/tools.js`; всеки вика функция от `src/services/` (същата като route-а). `server.js` пази само протокола и инструментите от Упр. 1.
- [ ] Махане на `api()`, `fetch`, `APP_URL` и `MCP_TIMEOUT_MS`. С това отпадат т. 2 от ревюто (Bearer заглавка, която API-то не приема) и т. 10 (токен по `http://` към външен хост).
- [ ] `authService.findSessionByToken(token)` — същата функция, която ползва cookie middleware-ът; MCP сървърът действа като потребителя на `MCP_TOKEN`.
- [ ] Липсващ, невалиден или изтекъл токен → `isError: true` с текст „Невалиден MCP токен.“ (AC-14, т. 4 от ревюто).
- [ ] Свободните места идват готови от сервиза (`free_seats`); MCP и UI само ги показват (т. 7 от ревюто, AC-2).
- [ ] `draft_event` проверява ролята така, както е решено в колоната „Who may call it“ в `SPEC.md` (т. 8 от ревюто; решава авторът).
- [ ] Ленива връзка с базата, за да минава CI conformance без `DATABASE_URL`.
- [ ] `MAX_DB_INT` в MCP трябва да съвпада с типа на `id` от миграциите (сега `integer`); същата граница се проверява и в route-а/сервиза — MCP проверката е само първа линия.
- [ ] Тестове с AC-13 и AC-14 в заглавието (PGlite, без мрежа).

## Начин на работа във всяка фаза
- Преди фазата: прочитам `docs/REQUIREMENTS.md` и съответните AC в `SPEC.md`.
- Докато пиша код, обяснявам накратко всяко решение (какво, защо, какво отхвърлих), за да може авторът да обясни всеки ред на защитата.
- Малки стъпки, `npm test` между тях; commit само с разрешение, push само с изрично питане.
- След фазата: статус и колоните „Къде“/„Проверка“ в `docs/REQUIREMENTS.md` (`[x]` само при проверено), запис в `AGENT_LOG.md`, ред в `USAGE.md` с числата от `/usage`, дадени от автора.

## Отворени въпроси
- **Гейтът за покритие.** Решено е ≥ 80% общо, без отделен гейт за services. Това се разминава с три неща в repo-то: `AGENTS.md` („100% of the service layer, 80% overall“), коментарите в `.github/workflows/ci.yml` (по подразбиране 100% за `src/services/**`, ако няма скрипт `coverage`) и `checks/ex4.mjs` (проверка „the service layer is gated at 100%“, която ще пада). Трябва решение дали да се обнови `AGENTS.md` и как да се отбележи пропадащата проверка в Упр. 4.
- **MCP лог в stderr (т. 5 от ревюто).** Пълният входящ ред, включително `draft_event.text`, остава в stderr по решение на автора. Преди Фаза 5/6 да се реши: остава ли така (и се записва в SPEC.md по изискване 16 и като изключение от AGENTS.md), или пълният ред се логва само при `MCP_DEBUG=1`.
- **Ръчни критерии.** 380/768/1280 px и навигацията с клавиатура се проверяват в браузъра; автоматичен тест би изисквал Playwright (нова зависимост и промяна в CI — и двете изискват питане).
