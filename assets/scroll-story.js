/**
 * The scroll story: motion tied to the scroll position. A section opts in with `data-sx` on its root (its value names
 * an optional behaviour below); inside it, any element with `data-sx-p="<mode>"` receives `--sx`, its progress from 0
 * to 1, and the stylesheet (assets/scroll-story.css) does all the moving and filling. Modes:
 *   exit   0 while the element's top is at the top of the viewport or lower, 1 once it has scrolled up by its height;
 *   view   0 as its top enters at the bottom, 1 as its bottom leaves at the top;
 *   enter  0 as its top enters, 1 once it is fully on screen (or fills the screen); 1 at the very end of the page,
 *          which the last element always reaches;
 *   pin    progress through a tall wrapper whose child sticks below the header.
 * Sections are set up at load and again when the theme editor re-renders them (`shopify:section:load`), torn down on
 * `shopify:section:unload`. Once a section's first values are in place it gets `sx-live`, so a stylesheet can ease the
 * changes that follow without animating the first measure. One scroll listener serves the page. Under reduced motion
 * nothing moves: the stylesheet shows every finished state, and no behaviour arms its "before" states.
 */
(function () {
  if (window.in1sScrollStory) return;
  window.in1sScrollStory = true;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var coarse = window.matchMedia('(pointer: coarse)');
  var roots = new Map();
  var queued = false;
  var lastWidth = window.innerWidth;
  var listening = false;
  var hashRestored = false;

  function clamp(value) { return value < 0 ? 0 : value > 1 ? 1 : value; }
  function isRtl(element) { return getComputedStyle(element).direction === 'rtl'; }
  function isPinned(stage) { return !!stage && getComputedStyle(stage).position === 'sticky'; }

  /* The header group's wrapper is what sticks (base.css), so pinned stages sit below its height. */
  function headerHeight() {
    var head = document.querySelector('body > :has(> .site-header)');
    return head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0;
  }

  function progress(element, mode, view) {
    var rect = element.getBoundingClientRect();
    if (mode === 'exit') return clamp(-rect.top / Math.max(1, rect.height));
    if (mode === 'enter') {
      if (view.atEnd) return 1;
      return clamp((view.height - rect.top) / Math.max(1, Math.min(rect.height, view.height)));
    }
    if (mode === 'pin') {
      var length = rect.height - (view.height - view.head);
      return length > 0 ? clamp((view.head - rect.top) / length) : 0;
    }
    return clamp((view.height - rect.top) / (view.height + rect.height));
  }

  /* ── behaviours ── */

  /* Stat numbers count with the scroll: their final value once the row is fully on screen. */
  var countScrub = {
    frame: function (root) {
      var row = root.querySelector('[data-sx-p="enter"]');
      if (!row) return;
      var amount = reduce.matches ? 1 : clamp(((row._sx || 0) - 0.15) / 0.85);
      root.querySelectorAll('[data-sx-count]').forEach(function (number) {
        var target = Number(number.dataset.sxCount);
        var value = !Number.isInteger(target) || target === 0 ? number.dataset.sxCount : Math.round(target * Math.min(1, amount));
        var text = (number.dataset.sxPrefix || '') + value + (number.dataset.sxSuffix || '');
        if (number.textContent !== text) number.textContent = text;
        number.classList.toggle('is-done', amount >= 1);
      });
    }
  };

  /* Steps slide sideways while the band is pinned: one pixel of scroll moves them one pixel, then a short hold. */
  var stepsScroll = {
    setup: function (root, state) {
      state.wrap = root.querySelector('.sx-steps');
      state.stage = root.querySelector('.sx-steps__stage');
      state.track = root.querySelector('.sx-steps__track');
      state.cards = state.track ? Array.prototype.slice.call(state.track.children) : [];
      if (state.track && 'ResizeObserver' in window) {
        state.observer = new ResizeObserver(function () { stepsScroll.measure(root, state); queue(); });
        state.observer.observe(state.track);
      }
    },
    measure: function (root, state) {
      if (!state.wrap || !state.track) return;
      state.pinned = isPinned(state.stage) && !reduce.matches;
      if (!state.pinned) {
        /* Not pinned (a phone, the editor): the cards sit in a grid and show their scenes finished. */
        state.wrap.style.height = '';
        state.distance = 0;
        state.cards.forEach(function (card) { card.classList.add('is-in'); });
        return;
      }
      state.distance = Math.max(0, state.track.scrollWidth - state.stage.clientWidth);
      var stageHeight = window.innerHeight - headerHeight();
      state.wrap.style.height = Math.round(stageHeight + state.distance + window.innerHeight * 0.12) + 'px';
    },
    frame: function (root, state, view) {
      if (!state.track) return;
      var rtl = isRtl(state.track);
      var shift = 0;
      if (state.pinned) {
        var scrolled = view.head - state.wrap.getBoundingClientRect().top;
        shift = Math.min(Math.max(0, scrolled), state.distance) * (rtl ? 1 : -1);
      }
      state.track.style.setProperty('--sx-tx', shift.toFixed(1) + 'px');
      state.cards.forEach(function (card) {
        var rect = card.getBoundingClientRect();
        var seen = !state.pinned || (rtl ? rect.right > window.innerWidth * 0.3 : rect.left < window.innerWidth * 0.7);
        if (seen && rect.top < view.height) card.classList.add('is-in');
      });
    },
    teardown: function (root, state) {
      if (state.observer) state.observer.disconnect();
      if (state.wrap) state.wrap.style.height = '';
    }
  };

  /* A site builds itself while the scene is pinned: captions step through, the heading retypes, the address changes. */
  var buildStory = {
    setup: function (root, state) {
      state.stage = root.querySelector('.sx-build__stage');
      state.captions = Array.prototype.slice.call(root.querySelectorAll('[data-sx-cap]'));
      state.heading = root.querySelector('[data-sx-from]');
      state.address = root.querySelector('[data-sx-sub]');
    },
    measure: function (root, state) { state.pinned = isPinned(state.stage) && !reduce.matches; },
    frame: function (root, state) {
      var count = state.captions.length;
      var p = state.pinned ? root._sx || 0 : 1;
      var step = count ? Math.min(count - 1, Math.floor(p * count)) : 0;
      state.captions.forEach(function (caption, index) { caption.classList.toggle('is-on', !state.pinned || index === step); });
      if (state.heading) {
        var from = state.heading.dataset.sxFrom;
        var to = state.heading.dataset.sxTo;
        var text = to;
        if (state.pinned && count > 1) {
          var typed = Math.round(clamp((p * count - 1.1) / 0.75) * to.length);
          text = typed === 0 ? from : to.slice(0, typed);
        }
        if (state.heading.textContent !== text) state.heading.textContent = text;
        state.heading.classList.toggle('is-editing', state.pinned && count > 1 && step === 1);
      }
      if (state.address) {
        var address = state.pinned && step < count - 1 ? state.address.dataset.sxSub : state.address.dataset.sxDomain;
        if (state.address.textContent !== address) state.address.textContent = address;
      }
    }
  };

  var behaviours = { 'count-scrub': countScrub, 'steps-scroll': stepsScroll, 'build-story': buildStory };

  /* ── the page ── */

  function measureAll() {
    document.documentElement.style.setProperty('--sx-head', headerHeight() + 'px');
    roots.forEach(function (state, root) { if (state.behaviour && state.behaviour.measure) state.behaviour.measure(root, state); });
  }

  function frame() {
    queued = false;
    var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    var view = { height: window.innerHeight, head: headerHeight(), atEnd: window.scrollY >= maxScroll - 1 };
    roots.forEach(function (state, root) {
      state.items.forEach(function (item) {
        if (!item.getClientRects().length) return;
        var value = reduce.matches ? 1 : progress(item, item.dataset.sxP, view);
        item._sx = value;
        item.style.setProperty('--sx', value.toFixed(4));
      });
      if (state.behaviour && state.behaviour.frame) state.behaviour.frame(root, state, view);
    });
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  }

  function onResize() {
    /* A touch screen's address bar showing or hiding changes only the height, and re-measuring then would make a pin
       jump; any other resize (a desktop window made taller, docked devtools) changes the pin's length and is measured. */
    var heightOnly = window.innerWidth === lastWidth;
    lastWidth = window.innerWidth;
    if (!heightOnly || !coarse.matches) measureAll();
    queue();
  }

  function remeasure() { measureAll(); queue(); }

  function listen(on) {
    if (on === listening) return;
    listening = on;
    var method = on ? 'addEventListener' : 'removeEventListener';
    window[method]('scroll', queue, { passive: true });
    window[method]('resize', onResize);
    reduce[method]('change', remeasure);
  }

  function setup(root) {
    if (roots.has(root)) return;
    var state = { behaviour: behaviours[root.dataset.sx] || null, items: [] };
    if (root.matches('[data-sx-p]')) state.items.push(root);
    root.querySelectorAll('[data-sx-p]').forEach(function (item) { state.items.push(item); });
    if (state.behaviour && state.behaviour.setup) state.behaviour.setup(root, state);
    if (!reduce.matches) root.classList.add('sx-armed');
    roots.set(root, state);
    listen(true);
    measureAll();
    frame();
    void root.offsetWidth;
    root.classList.add('sx-live');
  }

  function teardown(root) {
    var state = roots.get(root);
    if (!state) return;
    roots.delete(root);
    if (state.behaviour && state.behaviour.teardown) state.behaviour.teardown(root, state);
    root.classList.remove('sx-armed', 'sx-live');
    if (!roots.size) listen(false);
  }

  function each(root, fn) {
    if (root.matches && root.matches('[data-sx]')) fn(root);
    root.querySelectorAll('[data-sx]').forEach(fn);
  }

  /* The pins' heights are in the stylesheet before this runs, so a link to `/#pricing` already lands near its target;
     the steps' exact length is known only now, so the anchor is applied once more after the first setup. */
  function restoreHash() {
    if (hashRestored) return;
    hashRestored = true;
    if (!location.hash || location.hash.length < 2) return;
    var id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (error) { return; }
    var target = document.getElementById(id);
    if (target) requestAnimationFrame(function () { target.scrollIntoView(); });
  }

  function start() {
    each(document, setup);
    restoreHash();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.addEventListener('load', remeasure);

  document.addEventListener('shopify:section:load', function (event) { each(event.target, setup); });
  document.addEventListener('shopify:section:unload', function (event) { each(event.target, teardown); });
})();
