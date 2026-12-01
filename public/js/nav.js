// Горната навигация на всеки екран след вход: име, „Ново събитие“ само за организатор, „Изход“.
// Самата разметка е в HTML (нищо не прескача); тук се попълва и оживява.
import { ApiError, MESSAGES } from './api.js';
import { organizesAny } from './cards.js';

// Кой е вписан и в кои клубове е (ролите трябват и на екраните). При 401 api.js праща към входа.
export async function startPage(api) {
  const [{ user }, { clubs }] = await Promise.all([api.get('/api/auth/me'), api.get('/api/clubs')]);
  renderNav(api, user, clubs);
  return { user, clubs };
}

// Изречение за всяка грешка: от ApiError, иначе общото (бъг в кода не показва английски текст).
export function errorMessage(err) {
  if (err instanceof ApiError) return err.message;
  console.error(err);
  return MESSAGES.server;
}

export function renderNav(api, user, clubs) {
  const name = document.querySelector('[data-user-name]');
  if (name) name.textContent = user.display_name;
  for (const item of document.querySelectorAll('[data-organizer-only]')) item.hidden = !organizesAny(clubs);

  const logout = document.querySelector('[data-logout]');
  const problem = document.querySelector('[data-nav-error]');
  if (!logout || logout.dataset.ready) return;
  logout.dataset.ready = '1';
  logout.hidden = false;
  logout.addEventListener('click', async () => {
    const label = logout.textContent;
    logout.disabled = true;
    logout.setAttribute('aria-busy', 'true');
    logout.textContent = 'Излизане…';
    try {
      await api.post('/api/auth/logout');
      location.assign('/login.html');
    } catch (err) {
      logout.disabled = false;
      logout.removeAttribute('aria-busy');
      logout.textContent = label;
      if (problem) {
        problem.hidden = false;
        problem.textContent = errorMessage(err);
      }
      logout.focus();
    }
  });
}
