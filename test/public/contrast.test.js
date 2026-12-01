'use strict';
// Изискване 25: контраст на текста ≥ 4,5:1 (WCAG 2.x, относителна яркост), в светлата и в тъмната тема.
// Числата се смятат от tokens.css, затова смяна на цвят, която чупи контраста, чупи и теста.
// Ръчната проверка е с WebAIM Contrast Checker (docs/UI.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'css', 'tokens.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const [lightPart, darkPart = ''] = css.split(/@media\s*\(prefers-color-scheme:\s*dark\)/);

const colors = (part) => Object.fromEntries(
  [...part.matchAll(/(--color-[\w-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2].toLowerCase()]));
const light = colors(lightPart);
const dark = { ...light, ...colors(darkPart) };

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [текст, фон, минимум]. 3:1 е за рамки на полета и пръстена на фокуса (WCAG 1.4.11), не за текст.
const PAIRS = [
  ['--color-text', '--color-bg', 4.5],
  ['--color-text', '--color-surface', 4.5],
  ['--color-text', '--color-chip-bg', 4.5],
  ['--color-text-muted', '--color-bg', 4.5],
  ['--color-text-muted', '--color-surface', 4.5],
  ['--color-text-muted', '--color-disabled-bg', 4.5],
  ['--color-primary', '--color-bg', 4.5],
  ['--color-primary', '--color-surface', 4.5],
  ['--color-on-primary', '--color-primary', 4.5],
  ['--color-on-primary', '--color-primary-hover', 4.5],
  ['--color-danger', '--color-surface', 4.5],
  ['--color-danger', '--color-danger-bg', 4.5],
  ['--color-success', '--color-success-bg', 4.5],
  ['--color-ai', '--color-ai-bg', 4.5],
  ['--color-ai', '--color-surface', 4.5],
  ['--color-primary', '--color-ai-bg', 4.5],
  ['--color-border', '--color-surface', 3],
  ['--color-focus', '--color-bg', 3],
  ['--color-focus', '--color-surface', 3],
];

test('формулата за контраст дава известните стойности (черно/бяло 21:1, еднакви 1:1)', () => {
  assert.equal(ratio('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(ratio('#777777', '#777777'), 1);
});

test('тъмната тема предефинира всеки цвят от светлата', () => {
  const darkOwn = colors(darkPart);
  assert.ok(Object.keys(light).length >= 10, 'tokens.css няма цветове като --color-*: #rrggbb');
  for (const name of Object.keys(light)) assert.ok(name in darkOwn, `${name} липсва в тъмната тема`);
});

for (const [theme, t] of [['светлата', light], ['тъмната', dark]]) {
  test(`контраст в ${theme} тема: текст ≥ 4,5:1, рамки и фокус ≥ 3:1`, () => {
    for (const [fg, bg, min] of PAIRS) {
      assert.ok(t[fg] && t[bg], `липсва ${fg} или ${bg}`);
      const r = ratio(t[fg], t[bg]);
      assert.ok(r >= min, `${fg} ${t[fg]} върху ${bg} ${t[bg]}: ${r.toFixed(2)} < ${min}`);
    }
  });
}
