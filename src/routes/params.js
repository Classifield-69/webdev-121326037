'use strict';
// Превръщане на низове от адреса в числа за сервизите. Тук не се отказва нищо:
// нечисловата стойност става NaN и сервизът я отказва със своето изречение
// (същото, което получава и MCP). Само цифри, за да не мине „1e3“ или „0x10“.

const DIGITS = /^\d{1,10}$/;

// :id от пътя -> число или NaN.
const toId = (raw) => (DIGITS.test(raw) ? Number(raw) : Number.NaN);

// Параметър от query: липсва -> undefined; повторен (масив), празен или нечислов -> NaN.
const queryInt = (raw) => (raw === undefined ? undefined : toId(raw));

module.exports = { toId, queryInt };
