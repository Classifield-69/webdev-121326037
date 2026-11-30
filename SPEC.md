# Клубни събития

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
<!-- One line: lab booking, study groups, club events, or the own project the lecturer approved. -->

## Goals
- Организаторът на клуб създава, редактира и изтрива събития с ограничен капацитет.
- Членът вижда предстоящите събития с броя свободни места.
- Членът се записва и отписва с едно действие; пълно, започнало или вече записано събитие отказва записване с четимо изречение, и правилото важи еднакво за HTTP и MCP.
- Организаторът превръща едноредово описание в чернова (заглавие, резюме, тагове) чрез Claude, преглежда я и чак тогава записва; без модела приложението работи с детерминистична чернова.
- Едни и същи сервизни правила стоят зад REST API, уеб интерфейса и собствения MCP сървър.
- Приложението е разгърнато на публичен https адрес (Render + Neon), а CI пази тестовете, покритието и спецификацията зелени. 
## Non-goals
- Няма списък на чакащи, ако събитие се напълни просто не може да се запишеш.
- Без плащания.
- Няма качване на изображения и разпознаване на плакати.
- Няма администраторска роля, вход с други доставчици освен Google, възстановяване на парола по имейл.
- Без превод, само на български език.
## Constraints
- Стек: Node.js 22, Express 5, PostgreSQL (Neon, Frankfurt), драйвер pg; без ORM — SQL живее само в src/data/.
- Базата работи на Neon сървър.
- Интерфейс: статичен HTML/CSS/JS (ES модули) от public/, без build стъпка; говори със сървъра само през REST JSON под /api.
## The model feature
<!-- Which model, which modality, and what it does for a user.
     Name three things or the check fails: the input it receives, the output it produces,
     and what happens when the model is slow, rate-limited or wrong. -->
- Model: 
- Input:
- Output:
- When it fails:

## Auth
<!-- Local sign-in plus at least one provider. Say how an account signing in both ways stays one account. -->
- Local: регистрация и вход с имейл и парола (≥ 10 знака); паролата се хешира със scrypt (node:crypto) със случайна сол и се сравнява с timingSafeEqual. Сесията е случаен токен в бисквитка sid (HttpOnly, SameSite=Lax, Secure в продукция); в таблица sessions се пази само хешът на токена.
- Provider: Google OAuth 2.0 / OpenID Connect (authorization code с state), callback /api/auth/google/callback; данните за клиента са в GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET.
- Linking: един човек = един ред в users (уникален имейл). Google вход първо търси identities(provider='google', subject); ако няма, и Google казва email_verified=true, а имейлът съществува, свързва identity към този акаунт; ако имейлът не е потвърден, не свързва и не създава акаунт. Локална регистрация с имейл, който вече съществува, се отказва с 409. И двата входа създават една и съща сесия в sessions.
## MCP tools
<!-- At least three tools your own MCP server exposes over this project's data.
     Each tool calls the same service functions the HTTP API calls, so the same rules apply.
     A description shorter than 20 characters is not a description. -->
| Tool | What it does | Who may call it |
| --- | --- | --- |
|  |  |  |
- upcoming_events: Списък на предстоящите събития с клуб, начало, място, тагове и свободни места; по избор филтър по клуб.
- my_registrations: ъбитията, за които потребителят на токена е записан, подредени по начало.
- register: Записва потребителя на токена за събитие по event_id; отказва пълно, започнало, вече записано събитие или клуб, в който не е член.
- cancel_registration: Отписва потребителя на токена от събитие по event_id и освобождава мястото.
- draft_event: От едноредово описание прави чернова: заглавие, резюме и тагове, без да записва нищо.

## UI
<!-- Stack, and the three or more screens. The graded checklist lives in docs/UI.md. -->
Статичен HTML/CSS/JS от public/, дизайн токени в public/css/tokens.css (светла и тъмна тема чрез prefers-color-scheme), общ слой public/js/api.js за fetch и public/js/state.js за четирите състояния. Екрани:

- Вход / регистрация (login.html) - имейл и парола, бутон „Вход с Google“.
- Предстоящи събития (events.html) - карти със свободни места, бутони „Запиши ме“ / „Отпиши ме“.
- Моите записвания (my.html).
- Клубове (clubs.html) - списък и „Присъедини се“.
- Редактор на събитие за организатори (event-form.html) - поле за един ред + „Предложи“, формата и „Запази“. Всеки екран има състояния зареждане, празно, грешка и успех; чеклистът е в docs/UI.md. Контрастът се мери с WebAIM Contrast Checker и с тест по формулата на WCAG.

## Architecture
<!-- Exercise 3. One request traced through every layer, naming the file for each one,
     plus one place where your own code does not match this layering. -->
Слоеве: src/routes/* (HTTP: чете заявката, превежда резултат/грешка в статус) → src/services/* (правила и права, не знаят за HTTP/MCP) → src/data/* (единственото място със SQL) → PostgreSQL. mcp-server/tools.js вика същите src/services/*. Моделът е в src/model/geminiClient.js (единственият файл, който назовава доставчика) и се вика само от src/services/draftService.js.
## Acceptance criteria
<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-3 a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->

### Slice 1: събития и записване
- [AC-1] Гост се регистрира с имейл и парола ≥ 10 знака -> 201;в users.password_hash има scrypt хеш, а паролата като текст не се среща в нито една таблица.
- [AC-2] Вписан потребител вижда на /events.html само бъдещите събития, по начало, с клуб, дата, място, тагове и „Свободни места: X от Y“, където X = capacity - броя редове в registrations за събитието.
- [AC-3] Регистрация с имейл, който вече има акаунт (локален или от Google) -> 409 „Този имейл вече има акаунт. Влез с парола или с Google.“; броят редове в users не се променя.
- [AC-4] Изход (POST /api/auth/logout) трие реда от sessions

### Slice 2: Google log in
- [AC-5] Вход през Google с нов, потвърден имейл създава точно един ред в users, един в identities (google, sub) и сесия в sessions, както при локален вход.

### Slice 3: Записване и отписване
- [AC-6] Член на клуба се записва за бъдещо събитие със свободни места -> 201, ред в registrations, а броят свободни места на екрана намалява с 1 без презареждане.
- [AC-7] Записване за пълно събитие -> 409 „Събитието е пълно.“ и няма нов ред в registrations.
- [AC-8] Повторно записване за същото събитие -> 409 „Вече си записан за това събитие.“; при две едновременни заявки за последното място точно една получава 201, а редовете в registrations не надвишават capacity.
- [AC-9] Записване за събитие, което вече е започнало -> 409 „Събитието вече е започнало.“.
- [AC-10] Записване за събитие на клуб, на който не сте член -> 403 „Присъедини се към клуба, за да се запишеш.“
- [AC-11] Отписване (DELETE /api/events/:id/registrations/me) -> 204, редът изчезва и мястото се освобождава.

### Slice 4: Организаторът управлява събития
- [AC-12] Организатор на клуб създава събитие (заглавие, резюме, описание, тагове, начало, място, капацитет 1–1000) → 201 и ред в events с club_id и created_by.

### Slice 5: MCP server
- [AC-13] MCP register за пълно събитие връща isError: true със същото изречение като HTTP 409 „Събитието е пълно.“
- [AC-14] MCP сървърът действа като потребителя на MCP_TOKEN (обикновен ред в sessions): my_registrations връща само неговите записвания, а липсващ, невалиден или изтекъл токен дава isError: true „Невалиден MCP токен.“; в схемата няма администраторска роля.

### Slice 5: Interface
- [AC-15] Цветовете, отстоянията, шрифтовете и радиусите в public/css/
- [AC-16] При ширина 380, 768 и 1280 px нито един екран няма хоризонтално превъртане (проверено в DevTools, записано в docs/UI.md); тест проверява, че всяка страница има viewport meta, lang="bg" и смислен <title>.
- [AC-17] Показва се всяка грешка на екрана.


## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-1 |  |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->
