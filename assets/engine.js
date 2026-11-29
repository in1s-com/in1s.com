/**
 * The engine chapters' scenes (snippets/engine-illustration.liquid) draw themselves in as they scroll into view. A
 * chapter opts in with `data-ep` on its root. The script arms it (`ep-armed`, which hides the parts not yet shown)
 * only when motion is allowed and the browser can observe the view; each scene then gets `is-in` once it is a little
 * way on screen, and keeps it. Without this script, under reduced motion and in the theme editor (`data-ep-static`)
 * nothing is armed, so every scene is complete. Set up at load and again when the theme editor re-renders a section.
 */
(function () {
  if (window.in1sEngine) return;
  window.in1sEngine = true;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var observers = new Map();

  function setup(root) {
    teardown(root);
    if (reduce.matches || root.hasAttribute('data-ep-static') || !('IntersectionObserver' in window)) return;
    var scenes = root.querySelectorAll('.ep-scene');
    if (!scenes.length) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    /* A scene already on screen is shown as it is, never hidden and redrawn. */
    scenes.forEach(function (scene) {
      var rect = scene.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) scene.classList.add('is-in');
      else observer.observe(scene);
    });
    observers.set(root, observer);
    root.classList.add('ep-armed');
  }

  function teardown(root) {
    var observer = observers.get(root);
    if (observer) observer.disconnect();
    observers.delete(root);
    root.classList.remove('ep-armed');
  }

  function setupAll() {
    document.querySelectorAll('[data-ep]').forEach(setup);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupAll);
  else setupAll();

  document.addEventListener('shopify:section:load', function (event) {
    var root = event.target.querySelector('[data-ep]');
    if (root) setup(root);
  });
  document.addEventListener('shopify:section:unload', function (event) {
    var root = event.target.querySelector('[data-ep]');
    if (root) teardown(root);
  });

  /* Turning reduced motion on mid-visit shows every scene at once; turning it off leaves them as they are. */
  if (reduce.addEventListener) {
    reduce.addEventListener('change', function () {
      if (reduce.matches) Array.from(observers.keys()).forEach(teardown);
    });
  }
})();
