// Единственото място, където интерфейсът говори със сървъра (REST JSON под /api).
// Всяка грешка става ApiError с изречение на български (AC-17): изречението от сървъра,
// ако има такова, иначе общо изречение — никога суров JSON или HTML.

export const MESSAGES = {
  network: 'Сървърът не отговаря. Провери връзката и опитай пак.',
  timeout: 'Сървърът не отговори навреме. Опитай пак.',
  server: 'Нещо се обърка на сървъра. Опитай пак след малко.',
  request: 'Заявката не беше приета. Опитай пак.',
};

// 60 s: безплатният Render заспива и първата заявка след това може да чака близо минута.
// Екранът показва „зареждане“ през цялото време, така че дългият таймаут не е замръзнал екран.
const TIMEOUT_MS = 60_000;
const SENTENCE_MAX = 300;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 — няма отговор (мрежа или таймаут)
  }
}

const isTimeout = (err) => err?.name === 'TimeoutError' || err?.name === 'AbortError';

// Изречението от { error: "…" }, ако е обикновен текст; иначе null.
function sentenceFrom(data) {
  const text = typeof data?.error === 'string' ? data.error.trim() : '';
  if (text === '' || text.length > SENTENCE_MAX || /^[[{<]/.test(text)) return null;
  return text;
}

// Тялото като JSON или null, ако не е JSON. Таймаут по време на четене остава таймаут.
async function readJson(res) {
  if (!/application\/json/i.test(res.headers.get('content-type') ?? '')) return null;
  try {
    return await res.json();
  } catch (err) {
    if (isTimeout(err)) throw new ApiError(MESSAGES.timeout, 0);
    return null;
  }
}

// fetch и timeoutMs се подават в тестовете. onUnauthorized: какво да стане при 401 (страниците
// пращат към login.html); входът го изключва с redirectOn401: false, защото там 401 е „грешна парола“.
export function createApi({ fetch: doFetch = (...args) => globalThis.fetch(...args), timeoutMs = TIMEOUT_MS, onUnauthorized = () => {} } = {}) {
  async function request(method, path, body, { redirectOn401 = true } = {}) {
    const init = { method, headers: { accept: 'application/json' }, credentials: 'same-origin', signal: AbortSignal.timeout(timeoutMs) };
    if (method === 'POST' || method === 'PATCH') {
      init.headers['content-type'] = 'application/json'; // иначе 415 (защитата от CSRF)
      init.body = JSON.stringify(body ?? {});
    }

    let res;
    try {
      res = await doFetch(path, init);
    } catch (err) {
      throw new ApiError(isTimeout(err) ? MESSAGES.timeout : MESSAGES.network, 0);
    }
    if (res.status === 204) return null;

    const data = await readJson(res);
    if (res.ok) {
      if (data === null) throw new ApiError(MESSAGES.server, res.status);
      return data;
    }
    if (res.status === 401 && redirectOn401) onUnauthorized();
    throw new ApiError(sentenceFrom(data) ?? (res.status >= 500 ? MESSAGES.server : MESSAGES.request), res.status);
  }

  return {
    get: (path, options) => request('GET', path, undefined, options),
    post: (path, body, options) => request('POST', path, body, options),
    patch: (path, body, options) => request('PATCH', path, body, options),
    del: (path, options) => request('DELETE', path, undefined, options),
  };
}

// Клиентът на страниците: при 401 — към входа, с адреса, на който да се върне.
export function pageApi() {
  return createApi({
    onUnauthorized: () => {
      const next = encodeURIComponent(location.pathname + location.search);
      location.assign(`/login.html?next=${next}`);
    },
  });
}
