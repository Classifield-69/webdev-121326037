'use strict';
// docs/UI.md: всяко поле има етикет, който екранният четец чете — не само placeholder.
// Отметките за тагове се правят в public/js/event-form.js като <label><input>…</label>.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', 'public');
const pages = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));

test('всяко input, select и textarea в public/*.html има <label for="…"> със своето id', () => {
  let fields = 0;
  for (const page of pages) {
    const html = fs.readFileSync(path.join(dir, page), 'utf8');
    const labels = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
      fields += 1;
      const id = /\sid="([^"]+)"/.exec(m[2])?.[1];
      assert.ok(id, `${page}: <${m[1]}> без id`);
      assert.ok(labels.has(id), `${page}: #${id} няма <label for>`);
      assert.doesNotMatch(m[2], /placeholder=/, `${page}: #${id} разчита на placeholder`);
    }
  }
  assert.ok(fields >= 10, 'твърде малко полета — регулярният израз не ги вижда');
});

test('отметките за тагове се правят с <label> около <input>', () => {
  const js = fs.readFileSync(path.join(dir, 'js', 'event-form.js'), 'utf8');
  assert.match(js, /el\('label', \{ class: 'checkbox', for: `tag-\$\{i\}` \},\s*el\('input', \{ type: 'checkbox', id: `tag-\$\{i\}`/);
});
