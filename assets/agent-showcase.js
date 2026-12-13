/**
 * The agent band's played chat (`[data-kx-agent-demo]`, sections/agent-showcase.liquid). The markup is the finished
 * state; this script hides the steps (`is-armed`) and lets them in one by one (`is-play`, timed in
 * assets/agent-showcase.css) the first time the demo is seen. Under reduced motion, or with no IntersectionObserver,
 * it does nothing, so the finished state stays. Each demo is set up at load, and again in a section the theme editor
 * re-renders (`in1s:section:load`); its observer is dropped as soon as it has played, or when its section goes
 * (`in1s:section:unload`). The section does not load this script in the theme editor, where the demo stays as ordinary
 * content to click and edit; the events keep it right wherever it is loaded.
 */
(function () {
  if (window.in1sAgentShowcase) return;
  window.in1sAgentShowcase = true;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var observers = new Map();

  function setup(demo) {
    if (observers.has(demo) || reduce.matches || !('IntersectionObserver' in window)) return;
    demo.classList.add('is-armed');
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        demo.classList.add('is-play');
        teardown(demo);
      });
    }, { threshold: 0.35 });
    observer.observe(demo);
    observers.set(demo, observer);
  }

  function teardown(demo) {
    var observer = observers.get(demo);
    if (!observer) return;
    observer.disconnect();
    observers.delete(demo);
  }

  document.querySelectorAll('[data-kx-agent-demo]').forEach(setup);
  document.addEventListener('in1s:section:load', function (event) {
    event.target.querySelectorAll('[data-kx-agent-demo]').forEach(setup);
  });
  document.addEventListener('in1s:section:unload', function (event) {
    event.target.querySelectorAll('[data-kx-agent-demo]').forEach(teardown);
  });
})();
