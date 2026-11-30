# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-11-29 | Claude Code (Opus 5.5) | 30 (+51,586 cache write, +771,350 cache read) | 7,959 | — | $0.73 |
| 2026-11-30 | Claude Code (Opus 5.5, Haiku 5.5) | 58 (+268,170 cache write, +2,155,595 cache read) | 82,558 | — | $2.66 |

Източник: ccusage (чете локалните логове на Claude Code). Цената е по API цени — реално е покрита от абонамент Claude Pro.
