'use strict';
// Клиентът за Gemini — единственият файл, който назовава доставчика (SPEC: The model feature).
// REST с вградения fetch, без SDK. Не знае за базата и за правилата: връща суровия JSON от модела,
// а draftService го проверява срещу tags и при всеки отказ дава резервната чернова.
// Ключът е само в заглавката x-goog-api-key: не влиза в адреса, в грешките или в лога.

const MODEL_TIMEOUT_MS = 10_000;
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const TAGS_MAX = 5;

// reason: timeout | rate_limited | http | network | bad_response | bad_json. Само видът, без подробности
// от доставчика, защото съобщението му може да повтаря входа.
class ModelError extends Error {
  constructor(reason) {
    super(`Моделът не отговори: ${reason}`);
    this.name = 'ModelError';
    this.reason = reason;
  }
}

const SYSTEM = [
  'Помагаш на организатор на студентски клуб да опише събитие.',
  'От едно изречение на български направи чернова на български:',
  '- title: кратко заглавие, до 120 знака;',
  '- summary: резюме от едно-две изречения, до 280 знака;',
  `- tags: до ${TAGS_MAX} тага, само от разрешения списък; ако нито един не пасва, празен списък.`,
  'Не измисляй дата, час, място или цена, които ги няма в описанието.',
].join('\n');

function requestBody(text, tags) {
  const tagItems = tags.length ? { type: 'STRING', enum: tags } : { type: 'STRING' };
  return {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: `Разрешени тагове: ${tags.join(', ')}\nОписание: ${text}` }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          summary: { type: 'STRING' },
          tags: { type: 'ARRAY', items: tagItems, maxItems: TAGS_MAX },
        },
        required: ['title', 'summary', 'tags'],
        propertyOrdering: ['title', 'summary', 'tags'],
      },
      // Без temperature: в Gemini 3 е deprecated и се игнорира, а в следващите модели дава 400.
      // Мисленето се брои в maxOutputTokens, затова лимитът е с място за него (512 режеше JSON-а).
      maxOutputTokens: 2048,
      // Gemini 3 не изключва мисленето и не приема thinkingBudget: 0 (400 или таймаут, проба 2026-12-01).
      // „low“ е най-ниското ниво, което имат и gemini-3.8-flash, и gemini-3.5-flash(-lite).
      thinkingConfig: { thinkingLevel: 'low' },
    },
  };
}

function createGeminiClient({ apiKey, modelName, fetch = globalThis.fetch, timeoutMs = MODEL_TIMEOUT_MS } = {}) {
  if (!apiKey) throw new Error('createGeminiClient: липсва apiKey.');
  if (!modelName) throw new Error('createGeminiClient: липсва modelName.');
  const url = `${ENDPOINT}/${encodeURIComponent(modelName)}:generateContent`;

  // Вход: само описанието и имената на таговете (нищо за потребителя). Изход: обектът от модела.
  async function draft({ text, tags }) {
    // Един сигнал за цялата заявка: и за чакането на заглавките, и за четенето на тялото.
    const signal = AbortSignal.timeout(timeoutMs);
    let data;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(requestBody(text, tags)),
        signal,
      });
      if (res.status === 429) throw new ModelError('rate_limited');
      if (!res.ok) throw new ModelError('http');
      data = await res.json().catch((err) => {
        if (signal.aborted) throw err;
        throw new ModelError('bad_response');
      });
    } catch (err) {
      if (err instanceof ModelError) throw err;
      if (signal.aborted) throw new ModelError('timeout');
      throw new ModelError('network');
    }

    // Блокиран отговор (safety) няма candidates; текстът може да е разделен на няколко части.
    const parts = data?.candidates?.[0]?.content?.parts;
    const raw = Array.isArray(parts) ? parts.map((p) => p?.text ?? '').join('') : '';
    if (!raw) throw new ModelError('bad_response');
    try {
      return JSON.parse(raw);
    } catch {
      throw new ModelError('bad_json');
    }
  }

  return { draft };
}

module.exports = { createGeminiClient, ModelError, MODEL_TIMEOUT_MS };
