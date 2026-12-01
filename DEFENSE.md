# Defence notes

<!-- Exercise 5 writes this, before the defence, while the project is fresh.
     These are your own answers, in your own words. The question bank is on the course
     site under Resources → The defence. The committee will not ask whether an agent
     wrote the code; everyone in the room knows it did, and the course required it.
     It will ask whether the system is yours. -->

<!-- ЧЕРНОВА от агента (2026-12-01), само с факти от repo-то. Авторът я пренаписва със свои думи.
     Последният раздел е празен нарочно: пише го само авторът. -->

## What it does

Организаторите на студентски клубове публикуват събития с ограничен брой места. Членовете на клуба виждат предстоящите събития със свободните места и се записват или отписват с едно действие; пълно, започнало или вече записано събитие отказва с изречение на български. Организаторът може да превърне едно изречение в чернова (заглавие, резюме, тагове) с Gemini, а същите правила стоят зад уеб интерфейса, REST API-то и собствения MCP сървър.

Демо (на https://webdev-121326037.onrender.com, отворен предварително, защото Render заспива): вход → „Събития“ → „Запиши ме“ (местата намаляват без презареждане) → „Моите записвания“ → „Ново събитие“ → „Предложи“ (чернова от модела) → после същото записване от Claude Code през MCP и отказ за пълно събитие със същото изречение.

## The three files I will open

1. `src/services/registrationService.js`, because там се вижда правило, което се налага: в една транзакция `events.lockById` (`SELECT … FOR UPDATE`) и после редът на проверките 404 → 403 (не си член) → започнало → вече записан → пълно. Заключването е причината при две едновременни заявки за последното място само една да мине (AC-8, `npm run test:pg` с две истински `pg` връзки).
2. `mcp-server/tools.js`, because това е границата между слоевете: всеки MCP инструмент вика същата функция от `src/services/` като HTTP route-а, а потребителят идва от `authService.findSessionByToken(MCP_TOKEN)` — същата функция, която ползва бисквитката `sid`. В `mcp-server/` няма SQL, затова MCP не е втора, неохранявана врата към данните.
3. `src/services/draftService.js` (с `src/model/geminiClient.js` и `src/services/draftFallback.js`), because показва как се работи с модел, който може да е бавен, без лимит или да греши: таймаут 10 s, резервна чернова при всеки отказ, и проверка на изхода срещу таблицата `tags` и лимитите на формата, преди нещо да се покаже.

## Decisions I can defend

- Stack: Node.js 22 + Express 5, PostgreSQL в Neon с драйвера `pg` и без ORM, статичен HTML/CSS/JS от `public/` без build стъпка. Избрах го, защото шаблонът и CI вече бяха за Node, а суровият SQL, който живее само в `src/data/`, се обяснява ред по ред. Отхвърлих ORM (още един слой магия) и React/Vite (build стъпка и много зависимости за пет екрана). Бих сменил интерфейса с рамка, ако екраните станат много и състоянието между тях — сложно.
- Where the rules live: в `src/services/`. Сервизите хвърлят `ServiceError` с вид (`validation`, `unauthorized`, `forbidden`, `notFound`, `conflict`) и изречение и не знаят за HTTP и MCP; видът става статус само в `src/middleware/errors.js`, а MCP показва същото изречение с `isError: true`. Две изключения, които съм записал в SPEC.md: `free_seats` се смята в SQL в `src/data/events.js`, и `scripts/make-organizer.js` вика направо слоя с данни, защото няма администраторска роля.
- Authentication and authorization: локален вход със scrypt (N=2¹⁵, случайна сол, `timingSafeEqual`) и вход с Google (authorization code + PKCE и `state`, проверка на `iss`/`aud`/`exp`). Двата входа водят до един и същ ред в `sessions`; в базата е само SHA-256 на токена. Google се свързва към съществуващ акаунт само при `email_verified = true`. Middleware-ът дава само 401 (кой си); 403 (какво можеш) идва само от сервизите. Вместо CSRF токен — SameSite=Lax и задължителен `Content-Type: application/json`. Бих добавил ограничение на опитите за вход преди истински потребители.
- The model, and why that one: Gemini (`gemini-3.5-flash-lite`) през REST с вградения `fetch`: безплатен ключ без карта, JSON по схема, в която таговете са `enum` от `tags`, и добър български. Lite, защото задачата е три полета от едно изречение и трябва да е под 10 s: в пробата отговори за 0,7–1,3 s, без мислене, за около $0.00028 на чернова. Отхвърлих Claude и OpenAI (платен ключ), локален модел (не се побира в 512 MB на Render Free), preview моделите и псевдонимите `*-latest` (сменят се без предупреждение). Към доставчика отива само описанието и списъкът с тагове. Цената на безплатния план е, че Google може да ползва съдържанието; приех го, защото се праща само текст за публично събитие. Какво ме накара да сменя модела веднъж: `gemini-2.5-flash` върна 404 за нови ключове и черновите на живо са били резервните (от кога — не знам), без никой да забележи — резервният вариант работи толкова добре, че скрива провала. Би ме накарало да сменя пак: лични данни в заявката, спрян модел или цена.
- What the MCP server exposes, and what it deliberately does not: пет инструмента — `upcoming_events`, `my_registrations`, `register`, `cancel_registration`, `draft_event` (вместо `read_poster`, защото правя текстовия вариант на функцията с модел). Не излага създаване и редакция на събития, членство в клуб, нищо за други потребители и нищо администраторско: сървърът действа като един потребител с обикновена 7-дневна сесия и има точно неговите права. Работи локално по stdio, не е публичен.
- The database shape: `users`, `identities` (Google, UNIQUE (provider, subject)), `sessions`, `clubs`, `club_memberships` (много-към-много с `role` organizer/member), `tags`, `events`, `event_tags`, `registrations` (много-към-много users ↔ events с PRIMARY KEY (user_id, event_id), затова двойно записване е невъзможно и в базата). Капацитетът 1–1000 е CHECK, но „не повече от capacity записани“ не може да е CHECK, защото гледа много редове — затова е в сервиза със заключване. Всяка промяна е номерирана миграция в `migrations/`.

## How I know it works

- `npm test`: 354 теста, 353 минават, 1 skip — AC-8 с реален Postgres, който се пуска отделно с `npm run test:pg` срещу Neon клон `test`.
- Всеки от AC-1…AC-19 има тест с номера в заглавието (таблицата Traceability в SPEC.md; `node checks/ex3.mjs` 18/18).
- `npm run coverage`: `src/services/**` 100% редове, функции и разклонения; `src/**` 99.67% редове и 99.42% разклонения. CI пада под прага — видях го в B3, когато правило без тест направи `coverage` червен и Render не разгърна.
- Какво покритието не казва: V8 не брои операндите на `||`/`&&` като разклонения, затова 100% не значи, че всяко условие е проверено (B3). Затова пусках ръчни мутации — махната проверка за роля, токен, `email_verified`, таймаут — и съответните тестове падаха.
- Ръчно на живия адрес: записване от втори акаунт, вход с Google, втори акаунт → 403, rollback в Render, waterfall, 380/768/1280 px, само с клавиатура, контраст с WebAIM (docs/UI.md, READINESS.md).
- Не са проверени автоматично в CI: AC-8 и браузърните сценарии.

## What is wrong with it

Подредено по риск, от READINESS.md раздел 7:
1. Няма ограничение на опитите за вход — паролата може да се налучква.
2. Моделът може да бъде спрян от доставчика без предупреждение (това стана с `gemini-2.5-flash`): тогава всяка чернова е резервната, а приложението показва „Чернова без модела“, но никой не получава сигнал. Поправката с `gemini-3.5-flash-lite` е разгърната и проверена на живо, но следващото спиране пак няма да даде сигнал.
3. `/health` не проверява базата, затова Render вижда „здраво“, когато базата е паднала.
4. Вход с Google работи само за Test users, защото OAuth клиентът е в режим Testing.
5. Няма Content-Security-Policy.
6. AC-8 и браузърните тестове не са в CI.

## The thing in this repository I did not write and cannot explain

<!-- Answer this one honestly, in writing, before the defence. Everybody has one.
     Finding it now means you either learn it or say so plainly on the day, and both
     of those go better than being shown it by somebody else. -->

_(пише авторът)_
