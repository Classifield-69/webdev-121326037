'use strict';
// Клиентът за Gemini (C2) с фалшив fetch: тестът никога не стига до доставчика.
// Проверява се какво точно се праща, таймаутът и как всеки вид отказ става ModelError.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGeminiClient, ModelError, MODEL_TIMEOUT_MS } = require('../../src/model/geminiClient');

const KEY = 'fake-key-123';
const TAGS = ['спорт', 'музика', 'турнир'];

// Фалшив fetch: записва заявките и връща подадения отговор.
function fakeFetch(respond) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return respond(url, init);
  };
  fn.calls = calls;
  return fn;
}
// Обещание, което чака, докато сигналът не прекъсне заявката — като истински fetch, включително
// в това, че държи процеса жив (истинският държи отворен сокет). AbortSignal.timeout е с unref-нат
// таймер: без тази „дръжка“ в Node 22 цикълът на събития свършва преди таймаута и node:test
// отменя теста и всички след него („Promise resolution is still pending…“) — в CI, не в Node 25.
// След 5 s „сокетът“ се затваря сам с грешка, която не е таймаут: код без таймаут прави теста червен,
// вместо да остави CI да виси.
function untilAborted(signal, giveUpMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = setTimeout(() => reject(new TypeError('fetch failed: никой не прекъсна заявката')), giveUpMs);
    signal.addEventListener('abort', () => {
      clearTimeout(socket);
      reject(signal.reason);
    }, { once: true });
  });
}

const json = (status, data) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json' },
});
const answer = (obj) => json(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

const rejectsReason = (promise, reason) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof ModelError, err.stack);
  assert.equal(err.reason, reason);
  assert.doesNotMatch(err.message, new RegExp(KEY));
  return true;
});

test('AC-19 таймаутът по подразбиране е 10 s (SPEC: The model feature)', () => {
  assert.equal(MODEL_TIMEOUT_MS, 10_000);
});

test('AC-19 клиентът иска ключ и име на модел', () => {
  assert.throws(() => createGeminiClient({ apiKey: '', modelName: 'm', fetch: fakeFetch() }), /apiKey/);
  assert.throws(() => createGeminiClient({ apiKey: KEY, modelName: '', fetch: fakeFetch() }), /modelName/);
});

test('AC-19 заявката: модел в адреса, ключ само в заглавка, описание и тагове в тялото, JSON схема, най-ниското общо ниво на мислене', async () => {
  const fetch = fakeFetch(() => answer({ title: 'З', summary: 'Р', tags: ['спорт'] }));
  const client = createGeminiClient({ apiKey: KEY, modelName: 'gemini-3.5-flash-lite', fetch });
  await client.draft({ text: 'Турнир по шах в петък', tags: TAGS });

  assert.equal(fetch.calls.length, 1);
  const { url, init, body } = fetch.calls[0];
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.doesNotMatch(url, new RegExp(KEY));
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['x-goog-api-key'], KEY);
  assert.ok(init.signal instanceof AbortSignal);

  assert.match(body.contents[0].parts[0].text, /Турнир по шах в петък/);
  const cfg = body.generationConfig;
  assert.equal(cfg.responseMimeType, 'application/json');
  assert.deepEqual(cfg.responseSchema.required, ['title', 'summary', 'tags']);
  assert.deepEqual(cfg.responseSchema.properties.tags.items.enum, TAGS);
  assert.equal(cfg.responseSchema.properties.tags.maxItems, 5);
  // Gemini 3: мисленето се задава с ниво, не с бюджет (thinkingBudget: 0 → 400 или се игнорира).
  // „low“ е единственото ниво, което имат и gemini-3.8-flash, и gemini-3.5-flash(-lite).
  assert.deepEqual(cfg.thinkingConfig, { thinkingLevel: 'low' });
  // temperature е deprecated и се игнорира в Gemini 3, а в следващите модели дава 400.
  assert.equal('temperature' in cfg, false);
  // Мисленето се брои в maxOutputTokens: 512 режеше JSON-а; 2048 × $2.50/1M е под $0.006 на чернова.
  assert.equal(cfg.maxOutputTokens, 2048);
  // Към доставчика отива само описанието и таговете: единственото съдържание е точно това.
  assert.deepEqual(body.contents, [{ role: 'user',
    parts: [{ text: 'Разрешени тагове: спорт, музика, турнир\nОписание: Турнир по шах в петък' }] }]);
  assert.doesNotMatch(JSON.stringify(body), /@/);
});

test('AC-19 без тагове в базата схемата няма enum (празен enum е невалидна схема)', async () => {
  const fetch = fakeFetch(() => answer({ title: 'З', summary: 'Р', tags: [] }));
  await createGeminiClient({ apiKey: KEY, modelName: 'm', fetch }).draft({ text: 'x', tags: [] });
  assert.equal(fetch.calls[0].body.generationConfig.responseSchema.properties.tags.items.enum, undefined);
});

test('AC-19 успешен отговор: връща JSON обекта от модела без промени (проверката е в draftService)', async () => {
  const out = { title: 'Шахматен турнир', summary: 'Турнир за начинаещи.', tags: ['турнир', 'измислен'] };
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: fakeFetch(() => answer(out)) });
  assert.deepEqual(await client.draft({ text: 'x', tags: TAGS }), out);
});

test('AC-19 отговор в няколко части се слепва преди JSON.parse', async () => {
  const fetch = fakeFetch(() => json(200, { candidates: [{ content: { parts: [
    { text: '{"title":"З",' }, { text: '"summary":"Р","tags":[]}' }] } }] }));
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch });
  assert.deepEqual(await client.draft({ text: 'x', tags: TAGS }), { title: 'З', summary: 'Р', tags: [] });
});

test('AC-19 429 от доставчика -> ModelError rate_limited', async () => {
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: fakeFetch(() => json(429, { error: {} })) });
  await rejectsReason(client.draft({ text: 'x', tags: TAGS }), 'rate_limited');
});

test('AC-19 друга HTTP грешка (500, 403) -> ModelError http', async () => {
  for (const status of [500, 403]) {
    const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: fakeFetch(() => json(status, {})) });
    await rejectsReason(client.draft({ text: 'x', tags: TAGS }), 'http');
  }
});

test('AC-19 доставчик, който не отговаря, се прекъсва от таймаута -> ModelError timeout', async () => {
  // fetch чака, докато сигналът не прекъсне заявката — като истински fetch.
  const hanging = fakeFetch((url, init) => untilAborted(init.signal));
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: hanging, timeoutMs: 20 });
  const started = Date.now();
  await rejectsReason(client.draft({ text: 'x', tags: TAGS }), 'timeout');
  assert.ok(Date.now() - started < 2000);
});

test('AC-19 мрежова грешка -> ModelError network', async () => {
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm',
    fetch: fakeFetch(() => { throw new TypeError('fetch failed'); }) });
  await rejectsReason(client.draft({ text: 'x', tags: TAGS }), 'network');
});

test('AC-19 тяло, което не е JSON, или без кандидат (блокиран отговор) -> ModelError bad_response', async () => {
  const notJson = fakeFetch(() => new Response('<html>', { status: 200 }));
  await rejectsReason(createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: notJson })
    .draft({ text: 'x', tags: TAGS }), 'bad_response');
  const blocked = fakeFetch(() => json(200, { promptFeedback: { blockReason: 'SAFETY' } }));
  await rejectsReason(createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: blocked })
    .draft({ text: 'x', tags: TAGS }), 'bad_response');
  const noText = fakeFetch(() => json(200, { candidates: [{ content: { parts: [{}] } }] }));
  await rejectsReason(createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: noText })
    .draft({ text: 'x', tags: TAGS }), 'bad_response');
});

test('AC-19 текстът на модела не е JSON -> ModelError bad_json', async () => {
  const fetch = fakeFetch(() => json(200, { candidates: [{ content: { parts: [{ text: 'Ето черновата: …' }] } }] }));
  await rejectsReason(createGeminiClient({ apiKey: KEY, modelName: 'm', fetch })
    .draft({ text: 'x', tags: TAGS }), 'bad_json');
});

test('AC-19 по подразбиране клиентът ползва глобалния fetch (подменен тук, за да не излезе в мрежата)', async (t) => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    seen.push(String(url));
    return json(503, {});
  });
  await rejectsReason(createGeminiClient({ apiKey: KEY, modelName: 'm' }).draft({ text: 'x', tags: TAGS }), 'http');
  assert.equal(seen.length, 1);
});

test('AC-19 заглавките идват, но тялото спира по средата -> таймаутът важи и за четенето -> ModelError timeout', async () => {
  const stalled = fakeFetch((url, init) => ({
    status: 200,
    ok: true,
    json: () => untilAborted(init.signal),
  }));
  const client = createGeminiClient({ apiKey: KEY, modelName: 'm', fetch: stalled, timeoutMs: 20 });
  await rejectsReason(client.draft({ text: 'x', tags: TAGS }), 'timeout');
});
