'use strict';
// public/js/state.js: четирите състояния на екран (зареждане, празно, грешка, готово)
// и съобщенията за успех. DOM-ът е заменен с минимален фалшив обект.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'public', 'js', 'state.js')).href);

function fakeRoot() {
  const parts = ['loading', 'empty', 'error', 'ready'].map((s) => ({ dataset: { state: s }, hidden: false }));
  const errorText = { textContent: 'стар текст' };
  const attrs = {};
  return {
    parts, errorText, attrs,
    querySelectorAll: (sel) => (sel === '[data-state]' ? parts : []),
    querySelector: (sel) => (sel === '[data-state="error"] [data-error-text]' ? errorText : null),
    setAttribute: (k, v) => { attrs[k] = v; },
  };
}
const visible = (root) => root.parts.filter((p) => !p.hidden).map((p) => p.dataset.state);

test('pickState: зареждане -> грешка -> празно -> готово', async () => {
  const { pickState } = await load();
  assert.equal(pickState({ loading: true, error: 'x', items: [1] }), 'loading');
  assert.equal(pickState({ loading: false, error: 'Сървърът не отговаря.', items: [1] }), 'error');
  assert.equal(pickState({ loading: false, error: null, items: [] }), 'empty');
  assert.equal(pickState({ loading: false, error: null, items: [1] }), 'ready');
});

test('showState показва само едно състояние и слага aria-busy само при зареждане', async () => {
  const { showState } = await load();
  const root = fakeRoot();
  showState(root, 'loading');
  assert.deepEqual(visible(root), ['loading']);
  assert.equal(root.attrs['aria-busy'], 'true');
  showState(root, 'ready');
  assert.deepEqual(visible(root), ['ready']);
  assert.equal(root.attrs['aria-busy'], 'false');
  assert.equal(root.errorText.textContent, '');
});

test('AC-17 showState("error") слага изречението в елемента за грешка (той е role="alert" в HTML)', async () => {
  const { showState } = await load();
  const root = fakeRoot();
  showState(root, 'error', { error: 'Сървърът не отговаря. Провери връзката и опитай пак.' });
  assert.deepEqual(visible(root), ['error']);
  assert.equal(root.errorText.textContent, 'Сървърът не отговаря. Провери връзката и опитай пак.');
});

test('announce изчиства живия регион и пише съобщението отложено, за да се прочете и същото изречение', async () => {
  const { announce } = await load();
  const el = { textContent: 'Записан си за „А“.' };
  let later;
  announce(el, 'Записан си за „А“.', { defer: (fn) => { later = fn; } });
  assert.equal(el.textContent, '');
  later();
  assert.equal(el.textContent, 'Записан си за „А“.');
});
