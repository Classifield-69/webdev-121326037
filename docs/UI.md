# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

Екрани: `login.html` (вход, регистрация, Google), `events.html`, `my.html`, `clubs.html`, `event-form.html` (ново събитие и редакция с `?id=N`, чернова от модела); `index.html` само пренасочва.
Браузърните проверки по-долу (Фаза D, 2026-12-01) са от агента: истински Chrome без прозорец (headless), управляван през DevTools протокола от временен скрипт (не е в repo-то), срещу приложението върху PGlite с тестови данни и бавен фалшив модел. Ръчните проверки на автора на живия адрес (2026-12-01) са отделни изречения в „how I checked“: 380/768/1280 px, клавиатура, контраст с WebAIM, отказ при полето за капацитет, вход с Google, записване от втори акаунт, PATCH на чуждо събитие от втори акаунт → 403. Чернова от истинския Gemini на живия адрес: потвърдена след смяната на модела на `gemini-3.5-flash-lite` (авторът, 2026-12-01); преди това `gemini-2.5-flash` връщаше 404 и черновите бяха резервните (READINESS.md §7 т. 1). Не са проверявани: екранен четец (VoiceOver), Safari и Firefox.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: `public/css/tokens.css` — шрифт 14/16/20/24/32 px (`--font-size-1…5`), отстояния 4/8/12/16/24/32/48 px (`--space-1…7`), радиуси 6/12 px. `test/public/css.test.js` (AC-15) пада, ако в друг CSS файл има литерален цвят, `font-family`, или `margin`/`padding`/`gap`/`border-radius`/`font-size`, различни от `var(--…)` или 0; плюс самопроверка на правилото, проверка, че всяка `var(--…)` е дефинирана, и забрана на `style=`, `<style>` и `.style.` в HTML/JS.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Chrome (headless) с ширина 380, 768 и 1280 px за `login.html`, `events.html`, `my.html`, `clubs.html`, `event-form.html`, `event-form.html?id=1` и `/`: `document.documentElement.scrollWidth` е равно на `innerWidth` навсякъде и нито един елемент не излиза вдясно (18 + 3 измервания). Тестовите данни имат клуб и заглавие с по 80–130 знака — пренасят се. Снимки: [380](screenshots/events-380.png), [768](screenshots/events-768.png), [1280](screenshots/events-1280.png), [вход 380](screenshots/login-380.png). Ръчно от автора на https://webdev-121326037.onrender.com (2026-12-01): 380, 768 и 1280 px — без хоризонтално превъртане (AC-16).
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: скелетите на картите са в самия HTML с `min-height: var(--card-min-height)` (картите имат същия минимум); шрифтът е системен, няма изображения. Cumulative Layout Shift, измерен с `PerformanceObserver('layout-shift')` при 400 ms закъснение на мрежата: `events.html` 0,000 (1280 px) и 0,040 (380 px — картите са по-високи от скелета), `my.html`, `clubs.html`, `event-form.html` — 0,000. Под 0,1 („добро“ по Web Vitals).

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: скелетът и `aria-busy="true"` са в статичния HTML, затова се виждат с първата рисунка, преди JS. В Chrome при 1,5 s закъснение: след 1,2 s `aria-busy=true` и 3 скелета ([снимка](screenshots/events-loading.png)). Бутоните, които чакат сървъра, стават неактивни с `aria-busy` и текст („Записване…“, „Влизане…“, „Запазване…“). `test/public/state.test.js`.
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: `events.html` (без събития; с филтър — друг текст) и линк „Към клубовете“ — видяно от автора в браузъра; `my.html` „Не си записан за нито едно предстоящо събитие…“ + „Към събитията“ ([снимка](screenshots/my-empty.png)); `clubs.html` „Още няма клубове…“; `event-form.html` за член, който не е организатор, и за чуждо събитие — изречение и „Към събитията“ (Chrome).
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: AC-17 — `public/js/api.js` превръща 4xx/5xx, мрежа, таймаут, HTML от прокси и счупен JSON в изречение (`test/public/api.test.js`, срещу истинското приложение и с фалшив `fetch`); всяка страница показва изречението в `role="alert"` (`test/public/css.test.js`). В Chrome без мрежа: „Сървърът не отговаря. Провери връзката и опитай пак.“ + „Опитай пак“ ([снимка](screenshots/events-error.png)); грешна парола → „Грешен имейл или парола.“; празни полета → изречение до всяко поле и фокус на първото ([снимка](screenshots/form-errors.png)). Входът с Google без настройка вече не показва JSON, а изречение на `login.html`. На живия адрес (авторът, 2026-12-01): капацитет под броя на записаните → отказът се показва при полето; вход с Google през новите адреси работи.
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: AC-6 в Chrome: „Запиши ме“ с Enter → „Свободни места: 5 от 5“ става „4 от 5“ + „Записан си“, съобщение „Записан си за „Блиц турнир“.“ в `role="status"`, без нова навигация (`performance.timeOrigin` е същият) ([снимка](screenshots/events-success.png)); `test/public/cards.test.js` (AC-6 през `api.js`). На живия адрес (авторът, 2026-12-01) записване от втори акаунт работи. Отписване в `my.html` — картата изчезва; присъединяване — бутонът става „Запиши ме“; запис на събитие — „Събитието „…“ е създадено.“ и линк към списъка.

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: в Chrome само с клавишни събития (Tab, Shift+Tab, Enter, въвеждане на текст): регистрация → `/events.html`; „Запиши ме“ → местата намаляват; „Изход“ → `/login.html`; черновата и „Използвай предложението“ → фокус в „Заглавие“. Редът с Tab на `events.html`: „Към съдържанието“ → лого → Събития → Моите записвания → Клубове → Ново събитие → Изход → Клуб → бутоните на картите (неактивният „Няма свободни места“ се прескача). След действие фокусът остава на същата карта. До бутоните скриптът стигаше с `focus()`, а не с поредица от Tab; затова авторът мина сценария ръчно само с клавиатура на живия адрес (2026-12-01) — работи.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: `:focus-visible { outline: 3px solid var(--color-focus) }`; тест, че `outline: none/0` няма никъде. В Chrome всеки елемент от реда с Tab има `outline: solid 3px` и `:focus-visible`. Цветът на фокуса е ≥ 3:1 спрямо фона в двете теми (`test/public/contrast.test.js`).
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: `test/public/contrast.test.js` смята контраста по формулата на WCAG 2.x (относителна яркост) от `tokens.css` за 19 двойки цвят/фон в светлата и тъмната тема; най-нисък текст 5,39:1 (сив текст на неактивен бутон, светла тема; в тъмната 6,16:1), рамки на полета 3,77:1. Сверка с WebAIM Contrast Checker (https://webaim.org/resources/contrastchecker/) от автора (2026-12-01): `#565d66`/`#e6e7ea` 5,38:1, `#b42318`/`#fdecea` 5,74:1, `#0f5c7a`/`#ffffff` 7,41:1, `#a8afb9`/`#2a2e35` (тъмна) 6,16:1 — всички ≥ 4,5:1; разликата от 0,01 с теста е от закръгляне.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: `test/public/labels.test.js` — всяко `input`/`select`/`textarea` във всички страници има `<label for>` и няма `placeholder`; отметките за тагове са `<label><input></label>`. Грешките са свързани с полето чрез `aria-describedby` и `aria-invalid`; бутоните на картите сочат заглавието си с `aria-describedby`.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: `test/public-pages.test.js` (AC-16) — `lang="bg"`, viewport meta и `<title>` на всяка страница; заглавията са „<екран> · Клубни събития“, при редакция — „Редакция: <заглавие> · Клубни събития“ (Chrome).
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: `--tap: 2.75rem` (44 px) като `min-height` на бутони, полета, линковете в менюто и етикетите на отметките. В Chrome при 380, 768 и 1280 px нито един видим бутон, линк-бутон, линк в менюто, поле или етикет на отметка не е под 44 px височина.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: на живия адрес с `gemini-3.5-flash-lite` (авторът, 2026-12-01) черновата идва с етикет „Предложение от модела Gemini“ — „Лекция за грешки в дебюта“ от „Лекция за най-честите грешки в дебюта за начинаещи…“, таг „лекция“. С фалшив модел, който отговаря след 2,5 s: след 0,6 s бутонът е „Моделът мисли…“ (неактивен, `aria-busy`), под него пулсираща точка и „Моделът мисли… Обикновено отнема няколко секунди…“ в `role="status"`, а полетата на формата остават активни ([снимка](screenshots/model-thinking.png)). Пулсира точката, не текстът — иначе контрастът пада.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: без `GEMINI_API_KEY` (както при таймаут или 429, AC-19) панелът е „Чернова без модела: моделът не е достъпен…“ ([снимка](screenshots/model-fallback.png)); без мрежа — „Сървърът не отговаря…“ до полето за описание, бутонът е пак активен, а формата приема текст ([снимка](screenshots/model-failed.png)). `test/public/event-rules.test.js`. На живия адрес (авторът, 2026-12-01) провалът се видя и неволно: докато `gemini-2.5-flash` връщаше 404, черновите бяха резервни, а формата и записът работеха.
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: предложението е в отделен виолетов панел с пунктирна рамка, заглавие „Предложение от модела“ и „провери го, преди да го използваш. Нищо не е записано.“; полетата се попълват едва след „Използвай предложението“ и сменят само заглавие, резюме и тагове ([снимка](screenshots/model-suggestion.png)). Виолетовото (`--color-ai`) се ползва само за модела.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: тъмна тема по `prefers-color-scheme` (решение в SPEC.md), без превключвател — всеки цвят в `tokens.css` има стойност и за двете теми (тест), контрастът се проверява и за двете ([снимка](screenshots/login-dark.png)). Превключвател не е направен: щеше да иска запомняне на избора и още едно състояние за проверка.

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing. A link to them is enough; they do not have to be in the repo. -->
Снимките са от headless Chrome върху тестови данни (PGlite, фалшив модел за „мисли“), Фаза D, 2026-12-01.

| Състояние | Снимка |
|---|---|
| Зареждане (`events.html`) | ![Зареждане](screenshots/events-loading.png) |
| Празно (`my.html`) | ![Празно](screenshots/my-empty.png) |
| Грешка (`events.html`, без мрежа) | ![Грешка](screenshots/events-error.png) |
| Успех (`events.html`, след „Запиши ме“) | ![Успех](screenshots/events-success.png) |
| Грешки във формата | ![Форма](screenshots/form-errors.png) |
| Моделът мисли | ![Мисли](screenshots/model-thinking.png) |
| Предложение от модела | ![Предложение](screenshots/model-suggestion.png) |
| Без модела (fallback) | ![Fallback](screenshots/model-fallback.png) |
| Провалена заявка за чернова | ![Провал](screenshots/model-failed.png) |
| 380 / 768 / 1280 px | ![380](screenshots/events-380.png) ![768](screenshots/events-768.png) ![1280](screenshots/events-1280.png) |
| Тъмна тема | ![Тъмна](screenshots/login-dark.png) |
