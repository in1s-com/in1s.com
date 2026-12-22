(function () {
  /**
   * Runs setup once per matching element: at parse, and inside a section the theme editor re-renders
   * (`shopify:section:load`). A returned function is that element's cleanup (`shopify:section:unload`).
   */
  const setups = [];

  function each(root, selector, fn) {
    if (root.matches && root.matches(selector)) fn(root);
    root.querySelectorAll(selector).forEach(fn);
  }

  function run(entry, root) {
    each(root, entry.selector, function (element) {
      if (entry.active.has(element)) return;
      const cleanup = entry.setup(element);
      entry.active.set(element, typeof cleanup === 'function' ? cleanup : null);
    });
  }

  function onReady(selector, setup) {
    const entry = { selector: selector, setup: setup, active: new WeakMap() };
    setups.push(entry);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { run(entry, document); });
    } else {
      run(entry, document);
    }
  }

  document.addEventListener('shopify:section:load', function (event) {
    setups.forEach(function (entry) { run(entry, event.target); });
  });

  document.addEventListener('shopify:section:unload', function (event) {
    setups.forEach(function (entry) {
      each(event.target, entry.selector, function (element) {
        if (!entry.active.has(element)) return;
        const cleanup = entry.active.get(element);
        entry.active.delete(element);
        if (cleanup) cleanup();
      });
    });
  });

  /* The menu drawer is a <details>, so it opens with no script. This adds Escape, closing on a link or when the
     focus leaves it (it covers the page), and a correct label. */
  function setupDrawer(drawer) {
    const summary = drawer.querySelector('summary');

    function syncLabel() {
      const label = summary && summary.getAttribute(drawer.open ? 'data-close-label' : 'data-open-label');
      if (label) summary.setAttribute('aria-label', label);
    }

    function onKey(event) {
      if (event.key === 'Escape' && drawer.open) {
        drawer.open = false;
        if (summary) summary.focus();
      }
    }

    document.addEventListener('keydown', onKey);
    drawer.addEventListener('toggle', syncLabel);
    drawer.addEventListener('focusout', function (event) {
      if (event.relatedTarget && !drawer.contains(event.relatedTarget)) drawer.open = false;
    });
    drawer.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { drawer.open = false; });
    });

    return function () { document.removeEventListener('keydown', onKey); };
  }

  onReady('[data-drawer]', setupDrawer);

  /* The header's list menu is a <details>, so it opens with no script. This closes it on Escape (focus back on its
     toggle), on a click outside it, and when one of its links is followed. */
  function setupSiteMenu(menu) {
    const summary = menu.querySelector('summary');

    function onKey(event) {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        if (summary) summary.focus();
      }
    }

    function onClick(event) {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    }

    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    menu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { menu.open = false; });
    });

    return function () {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }

  onReady('[data-site-menu]', setupSiteMenu);
})();

/**
 * A refused {% form %} POST renders the page again with that form's error summary in it, wherever the form sits on
 * the page: focus moves to the summary, so a keyboard or screen-reader visitor starts at the errors (WCAG 3.3.1). The
 * summary has tabindex="-1", so it takes focus without joining the tab order. A {% form %} posts to its own id
 * (`#form_<handle>_<section>`), so with several forms showing errors the submitted one's summary wins, else the first.
 */
function submittedForm() {
  try {
    return document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch (error) {
    return null;
  }
}

const formWithErrors = submittedForm();
const formErrorSummary = (formWithErrors && formWithErrors.querySelector('[data-form-error-summary]'))
  || document.querySelector('[data-form-error-summary]');
if (formErrorSummary) {
  const focusFormErrorSummary = function () {
    const active = document.activeElement;
    if (!active || active === document.body || active === document.documentElement) {
      formErrorSummary.focus();
    }
  };
  focusFormErrorSummary();
  /* The browser scrolls to the page's fragment (the submitted form) after this deferred script has run, and moves focus
     to the page as it does (Chromium, measured): focus again once it has, and at load, while the visitor has focused
     nothing else. */
  document.addEventListener('DOMContentLoaded', function () { setTimeout(focusFormErrorSummary, 0); });
  window.addEventListener('load', focusFormErrorSummary);
}
