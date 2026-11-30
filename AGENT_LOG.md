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
