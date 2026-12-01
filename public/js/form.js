// Грешки във форма (AC-17): изречението е до полето (data-error-for), полето е aria-invalid
// и е свързано с изречението чрез aria-describedby (в HTML), а фокусът отива на първото.
// Отказ, който не е за едно поле, отива в общото поле на формата с role="alert".

const controlFor = (form, field) => form.querySelector(`[data-field="${field}"]`) ?? form.querySelector(`[name="${field}"]`);

export function clearErrors(form) {
  for (const text of form.querySelectorAll('[data-error-for]')) {
    text.hidden = true;
    text.textContent = '';
  }
  for (const control of form.querySelectorAll('[aria-invalid]')) control.removeAttribute('aria-invalid');
  const box = form.querySelector('[data-form-error]');
  if (box) box.hidden = true;
}

export function showErrors(form, errors) {
  for (const { field, message } of errors) {
    const text = form.querySelector(`[data-error-for="${field}"]`);
    if (text) {
      text.hidden = false;
      text.textContent = message;
    }
    for (const control of form.querySelectorAll(`[name="${field}"]`)) control.setAttribute('aria-invalid', 'true');
  }
  focusField(form, errors[0]?.field);
}

export function focusField(form, field) {
  const control = field ? controlFor(form, field) : null;
  if (!control) return;
  // Група отметки (тагове): фокус на първата отметка в нея.
  (control.matches('fieldset') ? control.querySelector('input') : control)?.focus();
}

export function showFormError(form, message) {
  const box = form.querySelector('[data-form-error]');
  box.hidden = false;
  box.querySelector('[data-error-text]').textContent = message; // след като е видим: role="alert" го чете
}
