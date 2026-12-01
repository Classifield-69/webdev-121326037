# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-09-13 | Codex (gpt-5) | 496 | 258 | — | $0.00 |
| 2026-10-21 | Gemini CLI (gemini-3.8-flash) | 20,272 | 64 | — | $0.02 |
| 2026-10-24 | Gemini CLI (gemini-3.8-flash) | 24,737 | 59 | — | $0.02 |
| 2026-11-29 | Claude Code (Opus 5.5) | 30 (+51,586 cache write, +771,350 cache read) | 7,959 | — | $0.73 |
| 2026-11-30 | Claude Code (Opus 5.5, Haiku 5.5) | 58 (+268,170 cache write, +2,155,595 cache read) | 82,558 | — | $2.66 |
| 2026-11-30 | Claude Code (Opus 5.5, Haiku 5.5) — останалото от деня след горния ред (вкл. A3 и A4) | 392 (+527,790 cache write, +16,977,442 cache read) | 316,318 | — | $13.94 |
| 2026-11-30 | Claude Code (Opus 5.5, Haiku 5.5) — сесия Фаза B: план, B1, SPEC.md (до 23:06) | 88 (+102,517 cache write, +4,191,965 cache read) | 35,804 | — | $2.38 |
| 2026-11-30 | Claude Code (Opus 5.5, Haiku 5.5) — останалото от деня след 23:06 | 18 (+13,623 cache write, +1,088,008 cache read) | 8,630 | — | $0.50 |
| 2026-12-01 | Claude Code (Opus 5.5, Haiku 5.5) — целият ден до ~17:40 UTC: B2–B4, C, D, червеният CI, Фаза E (до тук) | 520 (+946,513 cache write, +42,201,216 cache read) | 367,880 | — | $21.83 |
| 2026-12-01 | Claude Code (Opus 5.5, Haiku 5.5) — останалото до ~19:15 UTC: Фаза E (езикът, моделът, MCP) | 278 (+231,103 cache write, +25,159,644 cache read) | 122,002 | — | $8.72 |

Източник: ccusage (чете локалните логове на Claude Code). Цената е по API цени — реално е покрита от абонамент Claude Pro.
Вторият ред за 2026-11-30 е разликата между дневния сбор от `npx ccusage@latest daily` (450 / 398,876 / 795,960 cache write / 19,133,037 cache read / $16.60) и първия ред за деня; ccusage дава сбор по дни, не по сесии.
Третият ред за 2026-11-30 е разликата между дневния сбор в 23:06 (538 / 434,680 / 898,477 cache write / 23,325,002 cache read / $18.98) и сбора на предишните два реда (450 / 398,876 / 795,960 / 19,133,037 / $16.60). Сесията продължава след 23:06, затова останалото ще се види в следващото пускане на ccusage.
Четвъртият ред за 2026-11-30 е разликата между окончателния дневен сбор (`npx ccusage@latest daily`, пуснат от агента на 2026-12-01: 556 / 443,310 / 912,100 cache write / 24,413,010 cache read / $19.48) и сбора в 23:06 (538 / 434,680 / 898,477 / 23,325,002 / $18.98).
Първият ред за 2026-12-01 е дневният сбор от същото пускане (около 17:40 UTC). Денят и сесията на Фаза E продължават; остатъкът ще е разликата при следващото пускане.
Вторият ред за 2026-12-01 е разликата между дневния сбор в ~19:15 UTC (`npx ccusage@latest daily`, пуснат от агента: 798 / 489,882 / 1,177,616 cache write / 67,360,860 cache read / $30.55) и първия ред (520 / 367,880 / 946,513 / 42,201,216 / $21.83). Авторът пусна същата команда малко по-рано и получи 796 / 489,085 / 1,174,844 / 67,044,061 / $30.45; разликата е работата на агента между двете пускания. Сесията продължава. ccusage не дели по сесии, затова фазите от деня са в един ред.
Редовете за Codex и Gemini CLI са дневни сборове от същия отчет на ccusage (без cache); $0.00 за Codex е закръглението на ccusage, не безплатно.
