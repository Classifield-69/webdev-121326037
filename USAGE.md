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

Източник: ccusage (чете локалните логове на Claude Code). Цената е по API цени — реално е покрита от абонамент Claude Pro.
Вторият ред за 2026-11-30 е разликата между дневния сбор от `npx ccusage@latest daily` (450 / 398,876 / 795,960 cache write / 19,133,037 cache read / $16.60) и първия ред за деня; ccusage дава сбор по дни, не по сесии.
Третият ред за 2026-11-30 е разликата между дневния сбор в 23:06 (538 / 434,680 / 898,477 cache write / 23,325,002 cache read / $18.98) и сбора на предишните два реда (450 / 398,876 / 795,960 / 19,133,037 / $16.60). Сесията продължава след 23:06, затова останалото ще се види в следващото пускане на ccusage.
Редовете за Codex и Gemini CLI са дневни сборове от същия отчет на ccusage (без cache); $0.00 за Codex е закръглението на ccusage, не безплатно.
