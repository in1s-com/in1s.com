(function () {
  /* The form's lock opens again after this long, so a send that never left the browser can be tried again. */
  const LOCK_MS = 10000;

  function showError(control, message) {
    const field = control.closest('[data-form-field]');
    if (!field) return;
    /* A group of choices carries the state for all of them. */
    const state = control.closest('fieldset') || control;
    if (message) state.setAttribute('aria-invalid', 'true');
    else state.removeAttribute('aria-invalid');
    const line = field.querySelector('[data-form-field-error]');
    if (line && line.textContent !== message) line.textContent = message;
  }

  function focusSent(sent) {
    const active = document.activeElement;
    if (!active || active === document.body || active === document.documentElement) sent.focus();
  }

  function setup(card) {
    const sent = card.querySelector('[data-contact-sent]');
    if (sent) {
      /* The browser goes to the address's fragment (the form) after this script has run: focus again once it has. */
      focusSent(sent);
      setTimeout(function () { focusSent(sent); }, 0);
      window.addEventListener('load', function () { focusSent(sent); }, { once: true });
    }

    const form = card.querySelector('form');
    if (!form) return null;
    let timer = null;

    function unlock() {
      clearTimeout(timer);
      form.removeAttribute('data-submitting');
      form.removeAttribute('aria-busy');
    }

    /* The browser still judges every answer; only its bubble is replaced, by a line that stays beside the field. */
    form.noValidate = true;

    form.addEventListener('submit', function (event) {
      const invalid = Array.from(form.elements).filter(function (control) {
        return control.willValidate && !control.validity.valid;
      });
      if (!invalid.length && !form.hasAttribute('data-submitting')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!invalid.length) return;
      invalid.forEach(function (control) { showError(control, control.validationMessage); });
      invalid[0].focus();
    }, true);

    /* Judged once every other listener has run, so a send the CAPTCHA holds back does not lock the form. */
    form.addEventListener('submit', function (event) {
      setTimeout(function () {
        if (event.defaultPrevented) return;
        form.setAttribute('data-submitting', '');
        form.setAttribute('aria-busy', 'true');
        timer = setTimeout(unlock, LOCK_MS);
      }, 0);
    });

    /* An error goes as soon as its answer is right; nothing is marked wrong while it is still being typed. */
    form.addEventListener('input', function (event) {
      if (event.target.validity && event.target.validity.valid) showError(event.target, '');
    });

    window.addEventListener('pageshow', unlock);

    return function () {
      unlock();
      window.removeEventListener('pageshow', unlock);
    };
  }

  /* Each card once, and again when the theme editor draws the section anew. */
  const cleanups = new Map();

  function start(root) {
    root.querySelectorAll('[data-contact]').forEach(function (card) {
      if (!cleanups.has(card)) cleanups.set(card, setup(card));
    });
  }

  document.addEventListener('shopify:section:load', function (event) { start(event.target); });
  document.addEventListener('shopify:section:unload', function (event) {
    cleanups.forEach(function (cleanup, card) {
      if (!event.target.contains(card)) return;
      cleanups.delete(card);
      if (cleanup) cleanup();
    });
  });

  start(document);
})();
