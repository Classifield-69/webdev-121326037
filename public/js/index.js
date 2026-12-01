// Входната страница „/“: вписан -> /events.html, иначе -> /login.html (заедно с ?auth_error от стари връзки).
import { createApi } from './api.js';
import { showState } from './state.js';
import { errorMessage } from './nav.js';

const api = createApi();
const view = document.querySelector('[data-view]');

async function go() {
  showState(view, 'loading');
  try {
    await api.get('/api/auth/me');
    location.replace('/events.html');
  } catch (err) {
    if (err.status === 401) location.replace(`/login.html${location.search}`);
    else showState(view, 'error', { error: errorMessage(err) });
  }
}

view.querySelector('[data-retry]').addEventListener('click', go);
go();
