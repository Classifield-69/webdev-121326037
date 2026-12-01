'use strict';
// AC-15: цветове, отстояния, шрифтове и радиуси в public/css/ идват само от tokens.css.
// Проверката е по-строга от AC в три точки: font-size също е от токен (една скала, docs/UI.md),
// в HTML и JS няма вграден стил, а всяка използвана var(--…) е дефинирана в tokens.css.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', '..', 'public');
const CSS_DIR = path.join(PUBLIC, 'css');
const read = (file) => fs.readFileSync(file, 'utf8');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const filesIn = (dir, ext) => (fs.existsSync(dir)
  ? fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f))
  : []);

const cssFiles = filesIn(CSS_DIR, '.css');
const otherCss = cssFiles.filter((f) => path.basename(f) !== 'tokens.css');

// Всички декларации „свойство: стойност“ от файл (селекторите и @media се пропускат).
function declarations(css) {
  const out = [];
  for (const m of stripComments(css).matchAll(/([-a-z]+)\s*:\s*([^;{}]+)\s*(?=;|})/gi)) {
    out.push({ prop: m[1].toLowerCase(), value: m[2].trim() });
  }
  return out;
}

const LITERAL_COLOR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
// Свойства, чиято стойност трябва да е var(--…) или 0 (допускат се calc/min/max около токени).
const SPACING = /^(margin|padding|gap|row-gap|column-gap|border-radius|font-size)(-|$)/;

function onlyTokens(value) {
  const rest = value
    .replace(/var\(--[\w-]+\)/g, '')
    .replace(/\b(calc|min|max|clamp)\b/g, '');
  return /^[\s()+\-*/,.\d]*$/.test(rest) && !/\d+\s*[a-z%]/i.test(rest);
}

test('AC-15 в public/css/ има tokens.css и поне още един CSS файл', () => {
  assert.ok(cssFiles.some((f) => path.basename(f) === 'tokens.css'), 'липсва public/css/tokens.css');
  assert.ok(otherCss.length >= 1, 'няма CSS файл освен tokens.css');
});

test('AC-15 никой CSS файл освен tokens.css не съдържа литерален цвят (#hex, rgb(), hsl())', () => {
  for (const file of otherCss) {
    for (const { prop, value } of declarations(read(file))) {
      assert.doesNotMatch(value, LITERAL_COLOR, `${path.basename(file)}: ${prop}: ${value}`);
    }
  }
});

test('AC-15 font-family и font извън tokens.css са само var(--…) или inherit', () => {
  for (const file of otherCss) {
    for (const { prop, value } of declarations(read(file))) {
      if (prop !== 'font-family' && prop !== 'font') continue;
      assert.match(value, /^(var\(--[\w-]+\)|inherit)$/, `${path.basename(file)}: ${prop}: ${value}`);
    }
  }
});

test('AC-15 margin, padding, gap, border-radius и font-size извън tokens.css са само var(--…) или 0', () => {
  let checked = 0;
  for (const file of otherCss) {
    for (const { prop, value } of declarations(read(file))) {
      if (!SPACING.test(prop)) continue;
      checked += 1;
      assert.ok(onlyTokens(value), `${path.basename(file)}: ${prop}: ${value}`);
    }
  }
  assert.ok(checked > 0, 'няма нито една проверена декларация — парсерът не вижда CSS-а');
});

test('AC-15 проверката хваща литерални стойности (самопроверка на правилото)', () => {
  for (const bad of ['1rem', '8px', 'auto', '0 auto', 'calc(var(--space-2) + 4px)', '50%']) {
    assert.equal(onlyTokens(bad), false, bad);
  }
  for (const good of ['0', 'var(--space-2)', 'var(--space-2) var(--space-4)', 'calc(var(--space-2) * -1)']) {
    assert.equal(onlyTokens(good), true, good);
  }
  assert.match('#1f2328', LITERAL_COLOR);
  assert.match('rgb(0 0 0)', LITERAL_COLOR);
  assert.doesNotMatch('var(--color-text)', LITERAL_COLOR);
});

test('AC-15 всяка var(--…) в CSS е дефинирана в tokens.css (без печатни грешки в имената)', () => {
  const tokens = read(path.join(CSS_DIR, 'tokens.css'));
  const defined = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const file of cssFiles) {
    for (const m of read(file).matchAll(/var\((--[\w-]+)/g)) {
      assert.ok(defined.has(m[1]), `${path.basename(file)}: ${m[1]} не е в tokens.css`);
    }
  }
});

test('AC-15 tokens.css има светла и тъмна тема (prefers-color-scheme: dark) и шрифта като токен', () => {
  const tokens = stripComments(read(path.join(CSS_DIR, 'tokens.css')));
  assert.match(tokens, /@media\s*\(prefers-color-scheme:\s*dark\)/);
  assert.match(tokens, /--font-sans\s*:/);
  assert.match(tokens, /color-scheme\s*:\s*light dark/);
});

test('AC-15 в HTML и JS няма вграден стил (style="…", <style>, .style.)', () => {
  for (const file of filesIn(PUBLIC, '.html')) {
    const html = read(file);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `${path.basename(file)}: атрибут style`);
    assert.doesNotMatch(html, /<style[\s>]/i, `${path.basename(file)}: <style>`);
  }
  for (const file of filesIn(path.join(PUBLIC, 'js'), '.js')) {
    assert.doesNotMatch(read(file), /\.style\.|setAttribute\(\s*['"]style/, `${path.basename(file)}: стил от JS`);
  }
});

test('фокусът е видим: има :focus-visible и outline никъде не е изключен', () => {
  const all = otherCss.map((f) => stripComments(read(f))).join('\n');
  assert.match(all, /:focus-visible\s*[{,]/);
  assert.doesNotMatch(all, /outline\s*:\s*(none|0)\s*[;}]/);
});

test('AC-17 всяка страница със състояние „грешка“ показва изречението в елемент с role="alert"', () => {
  const pages = filesIn(PUBLIC, '.html').filter((f) => read(f).includes('data-state="error"'));
  assert.ok(pages.length > 0, 'няма страница със data-state="error"');
  for (const file of pages) {
    assert.match(read(file), /role="alert"[^>]*data-error-text|data-error-text[^>]*role="alert"/,
      `${path.basename(file)}: изречението за грешка не е в role="alert"`);
  }
});
