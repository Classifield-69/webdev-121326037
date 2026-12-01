// Четирите състояния на екран: loading, empty, error, ready.
// В HTML всяко състояние е елемент с data-state="…" вътре в общ контейнер; показва се само едно.
// Зареждането е видимо още от HTML (скелет), преди този модул да е тръгнал.

export function pickState({ loading, error, items }) {
  if (loading) return 'loading';
  if (error) return 'error';
  return items.length === 0 ? 'empty' : 'ready';
}

// Грешката се пише след като елементът е видим: role="alert" чете промяна, а не скрит текст.
export function showState(root, state, { error = '' } = {}) {
  for (const part of root.querySelectorAll('[data-state]')) part.hidden = part.dataset.state !== state;
  root.setAttribute('aria-busy', String(state === 'loading'));
  // Само изречението на състоянието „грешка“, не грешка на форма вътре в „готово“.
  const text = root.querySelector('[data-state="error"] [data-error-text]');
  if (text) text.textContent = state === 'error' ? error : '';
}

// Съобщение за успех в aria-live регион. Първо се изчиства, после се пише с малко закъснение,
// за да прочете екранният четец и същото изречение два пъти поред.
export function announce(el, message, { defer = (fn) => setTimeout(fn, 50) } = {}) {
  el.textContent = '';
  defer(() => { el.textContent = message; });
}
