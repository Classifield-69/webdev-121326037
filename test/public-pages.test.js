'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'public');
const pages = fs.existsSync(dir)
  ? fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.html'))
  : [];

test('AC-16 всяка страница в public/ има viewport meta, lang="bg" и смислен <title>', () => {
  assert.ok(pages.length > 0, 'няма нито една .html страница в public/');
  for (const page of pages) {
    const html = fs.readFileSync(path.join(dir, page), 'utf8');
    assert.match(html, /<html[^>]*\slang="bg"/, `${page}: липсва lang="bg"`);
    assert.match(html, /<meta[^>]*name="viewport"[^>]*content="[^"]*width=device-width/, `${page}: липсва viewport meta`);
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1].trim() ?? '';
    assert.ok(title.length >= 3, `${page}: <title> е празен или липсва`);
  }
});
