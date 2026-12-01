// Екранът „Вход / регистрация“ (/login.html): вход с имейл и парола, регистрация (име, имейл,
// парола), вход с Google (обикновен линк към /api/auth/google) и кодовете ?auth_error от Google.
import { createApi } from './api.js';
import { errorMessage } from './nav.js';
import { safeNext, authErrorMessage, validateLogin, validateRegister, fieldForAuth } from './auth.js';
import { clearErrors, showErrors, showFormError } from './form.js';
import { setBusy, clearBusy } from './card-view.js';

const api = createApi(); // тук 401 е „грешна парола“, не „влез“ — без пренасочване
const params = new URLSearchParams(location.search);
const next = safeNext(params.get('next'), location.origin);

// Грешка от Google входа: само известен код става изречение.
const googleError = authErrorMessage(params.get('auth_error'));
if (googleError) {
  const box = document.querySelector('[data-auth-error]');
  box.hidden = false;
  box.querySelector('[data-error-text]').textContent = googleError;
}

// Вече вписан (напр. стар отметнат адрес към /login.html) -> направо нататък.
api.get('/api/auth/me').then(() => location.replace(next), () => {});

const valuesOf = (form) => Object.fromEntries(new FormData(form));

function wire(form, { validate, path, busyLabel, body }) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const values = valuesOf(form);
    const errors = validate(values);
    if (errors.length) return showErrors(form, errors);

    const button = form.querySelector('[type="submit"]');
    setBusy(button, busyLabel);
    try {
      await api.post(path, body(values), { redirectOn401: false });
      location.assign(next);
    } catch (err) {
      clearBusy(button);
      const message = errorMessage(err);
      const field = fieldForAuth(message);
      if (field) showErrors(form, [{ field, message }]);
      else showFormError(form, message);
    }
  });
}

wire(document.getElementById('login-form'), {
  validate: validateLogin,
  path: '/api/auth/login',
  busyLabel: 'Влизане…',
  body: ({ email, password }) => ({ email: email.trim(), password }),
});

wire(document.getElementById('register-form'), {
  validate: validateRegister,
  path: '/api/auth/register',
  busyLabel: 'Създаване…',
  body: ({ display_name: name, email, password }) => ({ display_name: name.trim(), email: email.trim(), password }),
});
