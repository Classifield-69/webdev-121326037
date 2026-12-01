# Клубни събития

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
<!-- One line: lab booking, study groups, club events, or the own project the lecturer approved. -->
Клубни събития (Вариант А), с текстовия вариант на функцията с модел; затова MCP инструментът `read_poster` от темата е заменен с `draft_event`.

## Goals
- Организаторът на клуб създава и редактира събития с ограничен капацитет.
- Членът вижда предстоящите събития с броя свободни места.
- Членът се записва и отписва с едно действие; пълно, започнало или вече записано събитие отказва записване с четимо изречение, и правилото важи еднакво за HTTP и MCP.
- Организаторът превръща едноредово описание в чернова (заглавие, резюме, тагове) чрез Gemini, преглежда я и чак тогава записва; без модела приложението работи с детерминистична чернова.
- Едни и същи сервизни правила стоят зад REST API, уеб интерфейса и собствения MCP сървър.
- Приложението е разгърнато на публичен https адрес (Render + Neon), а CI пази тестовете, покритието и спецификацията зелени. 
## Non-goals
- Няма списък на чакащите: ако събитието се напълни, просто не може да се запишеш.
- Без плащания.
- Няма качване на изображения и разпознаване на плакати.
- Няма администраторска роля, вход с други доставчици освен Google и възстановяване на парола по имейл.
- Без превод, само на български език.
- Организаторът не изтрива събития; няма DELETE за събитие нито в REST, нито в MCP.
## Constraints
- Стек: Node.js 22, Express 5, PostgreSQL (Neon, Frankfurt), драйвер pg; без ORM — SQL живее само в src/data/.
- Базата работи на Neon сървър.
- Интерфейс: статичен HTML/CSS/JS (ES модули) от public/, без build стъпка; говори със сървъра само през REST JSON под /api.
## The model feature
<!-- Which model, which modality, and what it does for a user.
     Name three things or the check fails: the input it receives, the output it produces,
     and what happens when the model is slow, rate-limited or wrong. -->
- Model: Gemini (`MODEL_NAME`, по подразбиране gemini-3.5-flash-lite; мислене `thinkingLevel: "low"` — ниво, което имат и 3.5-flash-lite, и 3.8-flash, затова смяната на модела не иска промяна в кода) през REST API с ключ `GEMINI_API_KEY`; извиква се само от `src/services/draftService.js` чрез `src/model/geminiClient.js`.
- Why Gemini: безплатен ключ от AI Studio без карта, достатъчен за курсов проект; JSON изход по схема (`responseSchema`), в която таговете са изброени като `enum` от таблицата `tags`, така че моделът по-рядко връща непознат таг; добър български; вика се през REST с вградения `fetch`, без SDK и без нова зависимост. Отхвърлени: Claude и OpenAI — платен ключ; локален модел (Ollama) — не се побира в 512 MB на Render Free. Цената на безплатния план е описана в „Third party“.
- Input: едноредовото описание, което организаторът пише (до 300 знака), и списъкът с разрешени тагове от таблицата `tags`. Към доставчика не се праща нищо друго: нито имейл, нито име, нито данни за записвания.
- Output: чернова в JSON по схема — заглавие, резюме и до 5 тага. Таговете се проверяват срещу `tags`, а непознатите се махат; заглавие и резюме се режат до лимитите на формата. Нищо не се записва: организаторът преглежда черновата и чак тогава натиска „Запази“.
- When it fails: при липсващ ключ, таймаут (10 s), 429, грешка на доставчика или невалиден JSON се връща детерминистичната резервна чернова (заглавие от първите думи на описанието, резюме = описанието, тагове по ключови думи от `tags`); екранът казва, че черновата е без модела. Приложението работи и без модела.
- Logs: в логовете влизат само видът на грешката и времето за отговор; текстът на описанието не се записва нито в приложението, нито в MCP сървъра (MCP пише в stderr само method и id на заявката).
- Third party: в безплатния план на Gemini API Google може да ползва изпратеното съдържание за подобряване на продуктите си. Приет риск, защото се праща само текстът, който организаторът сам пише за публично събитие, и списъкът с тагове — без лични данни за потребители.

## Auth
<!-- Local sign-in plus at least one provider. Say how an account signing in both ways stays one account. -->
- Local: регистрация с име, имейл и парола (≥ 10 знака), вход с имейл и парола; паролата се хешира със scrypt (node:crypto) със случайна сол и се сравнява с timingSafeEqual. Сесията е случаен токен в бисквитка sid (HttpOnly, SameSite=Lax, Secure в продукция); в таблица sessions се пази само хешът на токена.
- Provider: Google OAuth 2.0 / OpenID Connect (authorization code с state), callback /api/auth/google/callback; данните за клиента са в GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET.
- Linking: един човек = един ред в users (уникален имейл). Входът с Google първо търси identities(provider='google', subject); ако няма, и Google казва email_verified=true, а имейлът съществува, свързва identity към този акаунт; ако имейлът не е потвърден, не свързва и не създава акаунт. Локална регистрация с имейл, който вече съществува, се отказва с 409. И двата входа създават една и съща сесия в sessions.
## MCP tools
<!-- At least three tools your own MCP server exposes over this project's data.
     Each tool calls the same service functions the HTTP API calls, so the same rules apply.
     A description shorter than 20 characters is not a description. -->
| Tool | What it does | Who may call it |
| --- | --- | --- |
| upcoming_events | Списък на предстоящите събития с клуб, начало, място, тагове и свободни места; по избор филтър по клуб. | всеки потребител с валиден MCP_TOKEN |
| my_registrations | Събитията, за които потребителят на токена е записан, подредени по начало. | всеки потребител с валиден MCP_TOKEN (вижда само своите) |
| register | Записва потребителя на токена за събитие по event_id; отказва пълно, започнало, вече записано събитие или клуб, в който не е член. | член на клуба на събитието |
| cancel_registration | Отписва потребителя на токена от събитие по event_id и освобождава мястото. | записаният потребител (само себе си) |
| draft_event | От едноредово описание прави чернова: заглавие, резюме и тагове, без да записва нищо. | организатор на поне един клуб |

## UI
<!-- Stack, and the three or more screens. The graded checklist lives in docs/UI.md. -->
Статичен HTML/CSS/JS от public/, дизайн токени в public/css/tokens.css (светла и тъмна тема чрез prefers-color-scheme), общ слой public/js/api.js за fetch и public/js/state.js за четирите състояния. Екрани:

- Вход / регистрация (login.html) — вход с имейл и парола, регистрация с име, имейл и парола, бутон „Вход с Google“.
- Предстоящи събития (events.html) — карти със свободни места, бутони „Запиши ме“ / „Отпиши ме“.
- Моите записвания (my.html).
- Клубове (clubs.html) — списък и „Присъедини се“.
- Редактор на събитие за организатори (event-form.html) — поле за един ред + „Предложи чернова“, формата и „Запази“. Всеки екран има състояния зареждане, празно, грешка и успех; чеклистът е в docs/UI.md. Контрастът се мери с WebAIM Contrast Checker и с тест по формулата на WCAG.

## Architecture
<!-- Exercise 3. One request traced through every layer, naming the file for each one,
     plus one place where your own code does not match this layering. -->
- Слоеве: `src/routes/*` (HTTP: чете заявката, превежда резултат или грешка в статус) → `src/services/*` (правила и права, не знаят за HTTP и MCP) → `src/data/*` (единственото място със SQL) → PostgreSQL. `mcp-server/tools.js` вика същите `src/services/*`. Моделът е в `src/model/geminiClient.js` и се вика само от `src/services/draftService.js`.
- Една заявка през всички слоеве — `POST /api/events/42/registrations` (AC-7):
  1. `src/app.js` → `src/middleware/requireJson.js` (415 без JSON) → `src/middleware/session.js` `loadUser`: бисквитката `sid` → `authService.findSessionByToken` → `src/data/sessions.js` (SHA-256 на токена) → `req.user`; `requireUser` дава 401.
  2. `src/routes/events.js`: `toId` от `src/routes/params.js` превръща „42“ в число и вика `registrationService.register(req.user, 42)`.
  3. `src/services/registrationService.js`: в една транзакция (`db.tx` от `src/data/db.js`) `events.lockById` (`SELECT … FOR UPDATE`) → `memberships.findRole` → започнало? → `registrations.exists` → `registrations.countForEvent` ≥ capacity → `ServiceError` от вид `conflict` с „Събитието е пълно.“
  4. `src/middleware/errors.js` превръща вида `conflict` в 409 и `{ "error": "Събитието е пълно." }`.
  5. Същата заявка през MCP: `mcp-server/server.js` → `tools.js` `register` → `findSessionByToken(MCP_TOKEN)` → същата `registrationService.register` → `ServiceError` става `isError: true` със същото изречение (AC-13).
- Рендиране по екрани: всички екрани се рендират в браузъра. Сървърът дава статичен HTML от `public/` (`express.static`), а ES модулът на екрана пита `/api` през `public/js/api.js` и попълва страницата. Причина: без build стъпка и без шаблони на сървъра; едно и също REST API за интерфейса и за MCP; всичко освен входа е зад вход, затова индексирането не е нужно. Цена: данните идват с втора вълна заявки след HTML и JS (виж READINESS.md, Request waterfall).
  - `login.html`: формите са в HTML и се виждат веднага; паралелно `GET /api/auth/me` пренасочва вече влезлия; при изпращане бутонът става „Влизане…“ / „Създаване…“ и е неактивен.
  - `events.html`: три скелета на карти с `aria-busy="true"` са в HTML, докато `/api/auth/me`, `/api/clubs` и `/api/events` отговорят паралелно; бутонът на картата става „Записване…“ по време на заявката.
  - `my.html`: два скелета на карти, докато `/api/auth/me`, `/api/clubs` и `/api/me/registrations` отговорят.
  - `clubs.html`: три по-ниски скелета, докато `/api/auth/me` и `/api/clubs` отговорят.
  - `event-form.html`: скелет на формата, докато `/api/auth/me`, `/api/clubs`, `/api/tags` (и `/api/events/:id` при редакция) отговорят; при „Предложи чернова“ — „Моделът мисли…“ в `role="status"`, а полетата остават активни.
  - `index.html`: „Проверяваме дали си влязъл…“, после пренасочва към `events.html` или `login.html`.
- Къде кодът не следва слоевете:
  - `scripts/make-organizer.js` вика направо `src/data/memberships.js` `makeOrganizer`, без сервиз и без проверка на права: първия организатор го назначава авторът с достъп до базата, защото няма администраторска роля. Няма HTTP или MCP път дотам.
  - Едно правило живее в слоя с данни: `free_seats` (capacity минус броя записвания) се смята в SQL в `src/data/events.js`, за да е еднакво за списъка, за HTTP и за MCP.
## Acceptance criteria
<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-3 a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->

### Slice 1: събития и записване
- [AC-1] Гост се регистрира с имейл и парола ≥ 10 знака -> 201; в users.password_hash има scrypt хеш, а паролата като текст не се среща в нито една таблица.
- [AC-2] Вписан потребител вижда на /events.html само бъдещите събития, по начало, с клуб, дата, място, тагове и „Свободни места: X от Y“, където X = capacity - броя редове в registrations за събитието.
- [AC-3] Регистрация с имейл, който вече има акаунт (локален или от Google) -> 409 „Този имейл вече има акаунт. Влез с парола или с Google.“; броят редове в users не се променя.
- [AC-4] Изход (POST /api/auth/logout) трие реда от sessions.

### Slice 2: Google log in
- [AC-5] Вход през Google с нов, потвърден имейл създава точно един ред в users, един в identities (google, sub) и сесия в sessions, както при локален вход.

### Slice 3: Записване и отписване
- [AC-6] Член на клуба се записва за бъдещо събитие със свободни места -> 201, ред в registrations, а броят свободни места на екрана намалява с 1 без презареждане.
- [AC-7] Записване за пълно събитие -> 409 „Събитието е пълно.“ и няма нов ред в registrations.
- [AC-8] Повторно записване за същото събитие -> 409 „Вече си записан за това събитие.“; при две едновременни заявки за последното място точно една получава 201, а редовете в registrations не надвишават capacity.
- [AC-9] Записване за събитие, което вече е започнало -> 409 „Събитието вече е започнало.“.
- [AC-10] Записване за събитие на клуб, на който не си член -> 403 „Присъедини се към клуба, за да се запишеш.“
- [AC-11] Отписване (DELETE /api/events/:id/registrations/me) -> 204, редът изчезва и мястото се освобождава.

### Slice 4: Организаторът управлява събития
- [AC-12] Организатор на клуб създава събитие (заглавие, резюме, описание, тагове, начало, място, капацитет 1–1000) → 201 и ред в events с club_id и created_by.
- [AC-18] Организатор на клуба на събитието го редактира (PATCH /api/events/:id: заглавие, резюме, описание, тагове, начало, място, капацитет 1–1000) → 200 и редът в events е променен. Член или организатор на друг клуб → 403 „Само организатор на клуба може да редактира събитието.“ и редът не се променя. Капацитет под броя на записаните → 409 „Капацитетът не може да е по-малък от броя на записаните.“

### Slice 5: MCP server
- [AC-13] MCP register за пълно събитие връща isError: true със същото изречение като HTTP 409 „Събитието е пълно.“
- [AC-14] MCP сървърът действа като потребителя на MCP_TOKEN (обикновен ред в sessions): my_registrations връща само неговите записвания, а липсващ, невалиден или изтекъл токен дава isError: true „Невалиден MCP токен.“; в схемата няма администраторска роля.

### Slice 6: Interface
- [AC-15] Цветовете, отстоянията, шрифтовете и радиусите в public/css/ идват само от CSS променливи, дефинирани в public/css/tokens.css (светла и тъмна тема); тест проверява, че нито един друг CSS файл не съдържа литерален цвят (#hex, rgb(), hsl()), font-family, или стойност на margin/padding/gap/border-radius, различна от var(--…) или 0.
- [AC-16] При ширина 380, 768 и 1280 px нито един екран няма хоризонтално превъртане (проверено в DevTools, записано в docs/UI.md); тест проверява, че всяка страница има viewport meta, lang="bg" и смислен <title>.
- [AC-17] Когато API върне грешка (4xx или 5xx), сървърът не отговори или изтече таймаут, екранът показва изречение на български в елемент с role="alert", никога суров JSON. При грешка в поле на формата изречението е до полето и фокусът отива на него.

### Slice 7: Чернова с модел
- [AC-19] Без GEMINI_API_KEY, при таймаут или 429 POST /api/events/draft → 200 с source "fallback", а таговете са само от tags.


## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-1 | `test/services/authService.test.js` „AC-1 регистрация с парола от 10 знака…“, „AC-1 парола от 9 знака…“; `test/routes/auth.test.js` „AC-1 POST /api/auth/register…“ |
| AC-2 | `test/services/eventService.test.js` „AC-2 listUpcoming връща само бъдещите…“, „AC-2 без филтър…“, „AC-2 limit…“, „AC-2 невалиден клуб или limit…“; `test/routes/events.test.js` „AC-2 GET /api/events…“, „AC-2 GET /api/events?limit=1…“; `test/public/cards.test.js` „AC-2 текстът за места е „Свободни места: X от Y““ (екранът /events.html) |
| AC-3 | `test/services/authService.test.js` „AC-3 регистрация със съществуващ локален имейл…“, „AC-3 имейл на акаунт само от Google…“, „AC-3 надпревара…“; `test/routes/auth.test.js` „AC-3 POST /api/auth/register със зает имейл…“ |
| AC-4 | `test/services/authService.test.js` „AC-4 изход трие реда от sessions…“; `test/routes/auth.test.js` „AC-4 POST /api/auth/logout…“ |
| AC-5 | `test/services/authService.google.test.js` „AC-5 вход с Google с нов, потвърден имейл…“, „AC-5 потвърден имейл на съществуващ локален акаунт…“, „AC-5 непотвърден имейл…“ (нов и съществуващ), „AC-5 повторен вход със същия sub…“, „AC-5 имейлът от Google се нормализира…“, „AC-5 без име от Google…“; `test/routes/auth.google.test.js` „AC-5 вход през Google с нов, потвърден имейл -> 302…“, „AC-5 бисквитката g_oauth се изтрива…“, „AC-5 непотвърден имейл -> /login.html?auth_error=unverified…“ |
| AC-6 | `test/services/registrationService.test.js` „AC-6 член се записва…“, „AC-6 организаторът на клуба също…“; `test/routes/registrations.test.js` „AC-6 POST /api/events/:id/registrations…“, „AC-6 POST без тяло…“; `test/public/cards.test.js` „AC-6 член се записва през api.js -> 201, а картата показва X-1 свободни места без нова заявка за списъка“, „AC-6 replaceEvent…“ (без презареждане — и в Chrome, docs/UI.md) |
| AC-7 | `test/services/registrationService.test.js` „AC-7 записване за пълно събитие…“; `test/routes/registrations.test.js` „AC-7 пълно събитие -> 409…“ |
| AC-8 | `test/services/registrationService.pg.test.js` „AC-8 две едновременни заявки за последното място (реален Postgres…)“ — `npm run test:pg`, в `npm test` е skip; `test/services/registrationService.test.js` „AC-8 повторно записване…“, „AC-8 вече записан за пълно…“, „AC-8 последното място…“, „AC-8 ако проверката е изпреварена… (23505)“; `test/routes/registrations.test.js` „AC-8 повторно записване -> 409…“ |
| AC-9 | `test/services/registrationService.test.js` „AC-9 записване за започнало събитие…“; `test/routes/registrations.test.js` „AC-9 започнало събитие -> 409…“ |
| AC-10 | `test/services/registrationService.test.js` „AC-10 записване за събитие на клуб…“, „AC-10 членството се проверява преди…“; `test/routes/registrations.test.js` „AC-10 клуб, на който не си член -> 403…“ |
| AC-11 | `test/services/registrationService.test.js` „AC-11 отписване -> редът изчезва…“, „AC-11 отписване без записване…“, „AC-11 отписване от започнало…“; `test/routes/registrations.test.js` „AC-11 DELETE …/registrations/me -> 204…“, „AC-11 отписване без записване -> 404…“; `test/public/cards.test.js` „AC-11 след отписване (204) картата освобождава едно място…“, „AC-11 на „Моите записвания“ отписаното събитие изчезва…“ |
| AC-12 | `test/services/eventService.test.js` „AC-12 организатор създава събитие…“, „AC-12 описание и тагове не са задължителни…“, „AC-12 член на клуба, чужд потребител…“, „AC-12 липсващ клуб…“, „AC-12 невалидни полета…“, „AC-12 таговете се приемат…“; `test/routes/events.test.js` „AC-12 POST /api/events от организатор…“, „AC-12 POST /api/events: член -> 403…“ |
| AC-18 | `test/services/eventService.test.js` „AC-18 организатор редактира всички полета…“, „AC-18 частична редакция…“, „AC-18 член или организатор на друг клуб…“, „AC-18 капацитет под броя…“, „AC-18 редакция: липсващо събитие…“, „AC-18 започнало събитие…“; `test/routes/events.test.js` „AC-18 PATCH /api/events/:id…“ |
| AC-13 | `test/mcp/tools.test.js` „AC-13 MCP register за пълно събитие -> ToolError (isError: true) със същото изречение като HTTP 409“, „AC-13 останалите откази на register…“, „AC-13 register и cancel_registration през MCP…“, „AC-13 event_id, който не е цяло число…“ |
| AC-14 | `test/mcp/tools.test.js` „AC-14 my_registrations връща само записванията на потребителя на MCP_TOKEN“, „AC-14 липсващ MCP_TOKEN…“, „AC-14 невалиден токен…“, „AC-14 изтекъл токен…“, „AC-14 токенът е обикновена сесия: след изход през HTTP…“, „AC-14 няма администраторска роля…“; `test/mcp/server.test.js` „AC-14 server.js без MCP_TOKEN: … isError: true“, „AC-14 server.js с токен, но без DATABASE_URL: … stderr има само method/id“ |
| AC-15 | `test/public/css.test.js` „AC-15 никой CSS файл освен tokens.css не съдържа литерален цвят…“, „AC-15 font-family и font извън tokens.css…“, „AC-15 margin, padding, gap, border-radius и font-size извън tokens.css…“, „AC-15 проверката хваща литерални стойности…“, „AC-15 всяка var(--…) в CSS е дефинирана в tokens.css…“, „AC-15 tokens.css има светла и тъмна тема…“, „AC-15 в HTML и JS няма вграден стил…“ |
| AC-16 | `test/public-pages.test.js` „AC-16 всяка страница в public/ има viewport meta, lang=…“; 380/768/1280 px без хоризонтално превъртане — в Chrome, записано в docs/UI.md |
| AC-17 | `test/public/api.test.js` „AC-17 409 от API-то (пълно събитие)…“, „AC-17 401 -> …“, „AC-17 404 и 400 от сървъра…“, „AC-17 5xx без изречение, HTML страница от прокси…“, „AC-17 2xx с тяло, което не е JSON…“, „AC-17 сървърът не отговаря…“, „AC-17 изтекъл таймаут…“, „AC-17 таймаут, докато се чете тялото…“; `test/public/css.test.js` „AC-17 всяка страница със състояние „грешка“ показва изречението в елемент с role="alert"“; `test/public/state.test.js` „AC-17 showState("error")…“; `test/public/auth.test.js` „AC-17 validateLogin…“, „AC-17 validateRegister…“, „AC-17 fieldForAuth…“; `test/public/event-rules.test.js` „AC-17 validateEvent…“ (2), „AC-17 fieldForEvent…“ (фокусът на полето — в Chrome, docs/UI.md) |
| AC-19 | `test/services/draftService.test.js` „AC-19 без модел (няма GEMINI_API_KEY) -> резервна чернова…“, „AC-19 таймаут, 429 и грешка на доставчика -> резервна чернова…“, „AC-19 таговете от модела се проверяват срещу tags…“, „AC-19 грешен отговор на модела…“, „AC-19 член, който не е организатор…“ и др.; `test/services/draftFallback.test.js` „AC-19 резервна чернова: …“; `test/model/geminiClient.test.js` „AC-19 429 от доставчика…“, „AC-19 доставчик, който не отговаря…“ и др.; `test/routes/drafts.test.js` „AC-19 таймаут или 429 от модела -> 200 с source "fallback"…“, „AC-19 с ключ в config и спрял доставчик…“; `test/config.test.js` „AC-19 config: …“ |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->
- Фаза A (REST, 2026-11-30): AC-1, 3, 4, 2, 12, 18, 6, 7, 9, 10, 11 минават на ниво сервиз и HTTP. Частите за екрана (AC-2 „на /events.html“, AC-6 „без презареждане“) остават за Фаза D.
- AC-8 е преосмислен: тест с две „едновременни“ заявки в PGlite минава винаги, защото PGlite сериализира транзакциите. Доказателството е `npm run test:pg` с две `pg` връзки срещу Neon клон `test`, а CI не го пуска.
- Агентът добави правила, които ги нямаше в спецификацията: започнало събитие не се редактира и от него не се отписва (409), отписване без записване дава 404, организаторът също може да се запише, редът на проверките при записване е 404 → 403 → започнало → вече записан → пълно. Приети от автора и записани в docs/PLAN.md.
- AC-18 (редакция) е добавен, защото описанието на темата в курса изисква организаторите да създават и редактират събития, а AC-12 покриваше само създаването.
- Фаза C (модел + MCP, 2026-12-01): AC-13, AC-14 и новият AC-19 минават. Агентът добави правила, които ги нямаше в спецификацията: правата за чернова се проверяват преди описанието (403 преди 400, както в eventService); резервното резюме се реже до 280 знака на граница на дума, защото описанието може да е 300, а резюмето в events е до 280; MCP проверява токена при всяко извикване, затова изтекла или изтрита сесия спира веднага; `upcoming_events` и `my_registrations` показват само предстоящите събития. Истинско извикване на Gemini не е правено от агента — проверява го авторът.
- Фаза D (интерфейс, 2026-12-01): AC-15, AC-16 и AC-17 минават с тестове. Частите за екрана на AC-2, AC-6 и AC-11 са доказани с тестове на логиката без DOM (`test/public/`) и в истински Chrome (headless, временен скрипт), а не с браузърен тест в `npm test`, защото Playwright би бил нова зависимост. AC-17 е пренаписан от автора: „Показва се всяка грешка на екрана“ не можеше да се провери. AC-15 се проверява по-строго от текста: и `font-size`, и вграден стил в HTML/JS, и неопределени `var(--…)`. Агентът добави неща, които спецификацията не казваше: `GET /api/tags` за отметките във формата; след вход с Google браузърът отива на `/events.html`, а при грешка и без настроен Google — на `/login.html?auth_error=<код>` вместо 503 JSON (решение на автора); `?next=` след вход приема само път от същия сайт; черновата попълва формата едва след „Използвай предложението“ и сменя само заглавие, резюме и тагове.
- Фаза E (2026-12-01): моделът по подразбиране е сменен от gemini-2.5-flash на gemini-3.5-flash-lite. 2.5-flash върна 404 („no longer available to new users“), а на живия адрес всяка чернова е била резервната, без никой да забележи — AC-19 (резервният вариант) работеше точно както е написан. Gemini 3 не приема `thinkingBudget: 0` (400 или таймаут), затова заявката е с `thinkingLevel: "low"`, без `temperature` и с `maxOutputTokens` 2048. Нищо в AC не се промени; поуката е, че AC-19 проверява провала на модела, а успехът му на живо не е критерий — проверява се ръчно (READINESS.md, Model feature).
