/**
 * The kinetic sections' motion: the orb in a note (`[data-kx-orb]`), numbers that count up (`[data-kx-count]`), and the
 * played tool demo (`[data-kx-demo]`). Each `[data-kx]` section is set up at load and again when the theme editor
 * re-renders it (`shopify:section:load`), and torn down on `shopify:section:unload`, so no timer, orb or beam outlives
 * its section. Under reduced motion nothing moves: numbers show their value, the demo shows its finished state.
 * Uses `window.in1sThinkingOrbs` and `window.in1sBorderBeam` when they are loaded, and does without them otherwise.
 */
(function () {
  if (window.in1sKinetic) return;
  window.in1sKinetic = true;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var active = new Map();

  /* ── helpers ── */

  function mountOrb(host, state, size, dark) {
    if (!window.in1sThinkingOrbs || !host) return null;
    var canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.replaceChildren(canvas);
    return window.in1sThinkingOrbs.mount(canvas, { state: state, size: size, dark: !!dark });
  }

  function isDarkBehind(element) {
    var color = getComputedStyle(element).color.match(/\d+/g);
    if (!color) return false;
    return (Number(color[0]) * 299 + Number(color[1]) * 587 + Number(color[2]) * 114) / 1000 > 140;
  }

  function list(text, separator) {
    return String(text || '').split(separator).map(function (item) { return item.trim(); }).filter(Boolean);
  }

  /* ── count-up ── */

  function setupCounts(root, cleanups) {
    var numbers = root.querySelectorAll('[data-kx-count]');
    if (!numbers.length) return;
    function show(el, value) { el.textContent = (el.dataset.kxPrefix || '') + value + (el.dataset.kxSuffix || ''); }
    function count(el) {
      var target = Number(el.dataset.kxCount) || 0;
      if (reduce.matches || target === 0 || !Number.isInteger(target)) { show(el, el.dataset.kxCount); return; }
      var start = performance.now();
      (function tick(now) {
        var p = Math.min(1, (now - start) / 1300);
        show(el, Math.round(target * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(tick);
      })(start);
    }
    if (!('IntersectionObserver' in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { observer.unobserve(entry.target); count(entry.target); }
      });
    }, { threshold: 0.6 });
    numbers.forEach(function (el) { observer.observe(el); });
    cleanups.push(function () { observer.disconnect(); });
  }

  /* ── the tool demo ── */

  var STEP_ORBS = { find_app: 'searching', gather: 'connecting', read: 'listening', design: 'shaping', writing: 'composing', building: 'weaving', checking: 'working' };

  function setupDemo(demo, cleanups) {
    var data;
    try { data = JSON.parse(demo.querySelector('[data-kx-samples]').textContent); } catch (e) { return; }
    var samples = (data.samples || []).filter(function (s) { return s && s.name; });
    if (!samples.length) return;

    var $ = function (selector) { return demo.querySelector(selector); };
    var tool = $('[data-kx-tool]'), field = $('[data-kx-field]'), typed = $('[data-kx-typed]');
    var build = $('[data-kx-build]'), buildText = $('[data-kx-build-text]'), steps = $('[data-kx-steps]');
    var pointer = $('.kx-demo__pointer'), site = $('[data-kx-site]'), viewport = $('[data-kx-viewport]');
    var placeholder = typed.innerHTML, buildLabel = buildText.textContent;
    var beamStart = window.in1sBorderBeam ? window.in1sBorderBeam.attach(tool, 'tool-start') : null;
    var beamResult = window.in1sBorderBeam ? window.in1sBorderBeam.attach($('[data-kx-laptop]'), 'tool-result') : null;
    var buildOrb = mountOrb($('[data-kx-build-orb]'), 'working', 20, true);
    var stepOrb = null, alive = true, visible = true, timers = new Set();

    function sleep(ms) {
      return new Promise(function (resolve) {
        var id = setTimeout(function () { timers.delete(id); resolve(); }, ms);
        timers.add(id);
      });
    }
    async function whenShown() { while (alive && (!visible || document.hidden)) await sleep(400); }
    async function typeInto(el, text, speed) {
      el.textContent = '';
      for (var i = 0; i < text.length && alive; i++) { el.textContent += text[i]; await sleep(speed); }
    }
    function pointAt(el, dx, dy) {
      var d = demo.getBoundingClientRect(), r = el.getBoundingClientRect();
      pointer.style.transform = 'translate(' + (r.left - d.left + r.width * dx) + 'px,' + (r.top - d.top + r.height * dy) + 'px)';
    }
    async function click() { pointer.classList.remove('is-click'); void pointer.offsetWidth; pointer.classList.add('is-click'); await sleep(250); }
    function colors(sample) {
      ['--kx-a1', '--kx-a2', '--kx-a3'].forEach(function (name, i) { demo.style.setProperty(name, sample.colors[i] || ''); });
    }
    function setProgress(done) {
      var pct = Math.round(done / steps.children.length * 100);
      $('[data-kx-bar]').style.width = pct + '%';
      $('[data-kx-pct]').textContent = pct + '%';
    }

    function fill(sample) {
      demo.className = 'kx-demo';
      ['--kx-a1', '--kx-a2', '--kx-a3'].forEach(function (name) { demo.style.removeProperty(name); });
      typed.innerHTML = placeholder;
      build.classList.remove('is-busy');
      buildText.textContent = buildLabel;
      Array.prototype.forEach.call(steps.children, function (row) { row.className = ''; });
      setProgress(0);
      $('[data-kx-url]').textContent = '…';
      $('[data-kx-name]').textContent = '';
      $('[data-kx-head]').textContent = '';
      $('[data-kx-sub]').textContent = '';
      $('[data-kx-phone-head]').textContent = sample.headline || '';
      $('[data-kx-feats]').replaceChildren.apply($('[data-kx-feats]'), list(sample.features, ',').slice(0, 3).map(function (text) {
        var item = document.createElement('div'); item.append(document.createElement('i'), text); return item;
      }));
      $('[data-kx-quote]').textContent = sample.quote || '';
      $('[data-kx-faq]').replaceChildren.apply($('[data-kx-faq]'), list(sample.questions, '\n').slice(0, 3).map(function (text) {
        var item = document.createElement('div'); var q = document.createElement('span'); q.textContent = text;
        var plus = document.createElement('span'); plus.textContent = '+'; item.append(q, plus); return item;
      }));
      $('[data-kx-foot]').textContent = '© ' + sample.name;
      $('[data-kx-tags]').replaceChildren.apply($('[data-kx-tags]'), list(sample.tags, ',').slice(0, 5).map(function (text) {
        var tag = document.createElement('span'); tag.textContent = text; return tag;
      }));
      $('[data-kx-palette]').replaceChildren.apply($('[data-kx-palette]'), samples.map(function (s) {
        var swatch = document.createElement('span');
        swatch.style.background = 'linear-gradient(135deg,' + (s.colors[0] || '#000') + ',' + (s.colors[1] || '#999') + ')';
        return swatch;
      }));
      demo.querySelectorAll('.kx-site__blk').forEach(function (b) { b.classList.remove('is-in'); });
      site.style.transition = 'none'; site.style.transform = 'none'; void site.offsetWidth; site.style.transition = '';
      pointer.classList.remove('is-shown');
    }

    function showFinished(sample) {
      fill(sample);
      colors(sample);
      tool.classList.add('is-done');
      Array.prototype.forEach.call(steps.children, function (row) { row.className = 'is-ok'; });
      setProgress(steps.children.length);
      $('[data-kx-url]').textContent = sample.host + '.in1s.com';
      $('[data-kx-name]').textContent = sample.name;
      $('[data-kx-head]').textContent = sample.headline || '';
      $('[data-kx-sub]').textContent = sample.text || '';
      demo.classList.add('has-shots', 'is-styled', 'is-written', 'is-building', 'is-ready');
      demo.querySelectorAll('.kx-site__blk').forEach(function (b) { b.classList.add('is-in'); });
      $('[data-kx-ready]').textContent = sample.host + '.in1s.com ' + (data.ready || '');
    }

    async function stepEffect(id, sample, index) {
      if (id === 'find_app') {
        await sleep(700);
        $('[data-kx-url]').textContent = sample.host + '.in1s.com';
        $('[data-kx-name]').textContent = sample.name;
        colors(sample);
        await sleep(500);
      } else if (id === 'gather') {
        await sleep(500); demo.classList.add('has-shots'); await sleep(800);
      } else if (id === 'read') {
        var tags = demo.querySelectorAll('[data-kx-tags] span');
        for (var t = 0; t < tags.length && alive; t++) { tags[t].classList.add('is-on'); await sleep(260); }
        await sleep(500);
        tags.forEach(function (tag) { tag.classList.remove('is-on'); });
        await sleep(250);
      } else if (id === 'design') {
        demo.classList.add('is-designing');
        var swatches = demo.querySelectorAll('[data-kx-palette] span');
        for (var k = 0; k < 4 && alive; k++) {
          swatches.forEach(function (s) { s.classList.remove('is-pick'); });
          swatches[k % swatches.length].classList.add('is-pick');
          await sleep(260);
        }
        swatches.forEach(function (s) { s.classList.remove('is-pick'); });
        if (swatches[index]) swatches[index].classList.add('is-pick');
        demo.classList.add('is-styled');
        await sleep(700);
        demo.classList.remove('is-designing');
        await sleep(200);
      } else if (id === 'writing') {
        demo.classList.add('is-written');
        await typeInto($('[data-kx-head]'), sample.headline || '', 26);
        await typeInto($('[data-kx-sub]'), sample.text || '', 9);
        await sleep(250);
      } else if (id === 'building') {
        demo.classList.add('is-building');
        var blocks = demo.querySelectorAll('.kx-site__blk');
        for (var b = 0; b < blocks.length && alive; b++) { blocks[b].classList.add('is-in'); await sleep(380); }
        await sleep(300);
      } else {
        demo.classList.add('is-checking'); await sleep(1400);
      }
    }

    async function play(index) {
      var sample = samples[index];
      fill(sample);
      if (beamStart) beamStart.on();
      await sleep(900); await whenShown(); if (!alive) return;
      var d = demo.getBoundingClientRect();
      pointer.style.transition = 'none';
      pointer.style.transform = 'translate(' + d.width * 0.55 + 'px,' + d.height * 0.8 + 'px)';
      void pointer.offsetWidth;
      pointer.style.transition = '';
      pointer.classList.add('is-shown');
      await sleep(200); pointAt(field, 0.3, 0.6); await sleep(850); await click();
      field.classList.add('is-focus');
      await typeInto(typed, sample.link || '', 14);
      field.classList.remove('is-focus');
      await sleep(300);
      var chip = demo.querySelectorAll('.kx-demo__chips span')[3];
      if (chip) { pointAt(chip, 0.4, 0.6); await sleep(800); await click(); chip.classList.add('is-on'); await sleep(350); }
      pointAt(build, 0.62, 0.55); await sleep(800); await click();
      if (!alive) return;
      build.classList.add('is-busy');
      buildText.textContent = data.building || buildLabel;
      if (beamStart) beamStart.off();
      await sleep(500);
      pointer.classList.remove('is-shown');
      tool.classList.add('is-running');
      var rows = steps.children;
      for (var i = 0; i < rows.length && alive; i++) {
        await whenShown();
        var row = rows[i];
        row.className = 'is-run';
        stepOrb = mountOrb(row.querySelector('.kx-demo__mark'), STEP_ORBS[row.dataset.kxStep] || 'working', 20, false);
        await stepEffect(row.dataset.kxStep, sample, index);
        if (stepOrb) { stepOrb.destroy(); stepOrb = null; }
        row.querySelector('.kx-demo__mark').replaceChildren();
        row.className = 'is-ok';
        setProgress(i + 1);
      }
      if (!alive) return;
      demo.classList.remove('is-checking');
      tool.classList.remove('is-running');
      tool.classList.add('is-done');
      build.classList.remove('is-busy');
      demo.classList.add('is-ready');
      $('[data-kx-ready]').textContent = sample.host + '.in1s.com ' + (data.ready || '');
      if (beamResult) beamResult.flash(4000);
      await sleep(900);
      site.style.transform = 'translateY(-' + Math.max(0, site.scrollHeight - viewport.clientHeight) + 'px)';
      await sleep(6200);
      site.style.transform = 'none';
      await sleep(2400);
      tool.classList.remove('is-done');
    }

    var observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(function (entries) { visible = entries[entries.length - 1].isIntersecting; })
      : null;
    if (observer) observer.observe(demo);

    if (reduce.matches) {
      showFinished(samples[0]);
    } else {
      (async function () {
        for (var n = 0; alive; n = (n + 1) % samples.length) await play(n);
      })();
    }

    cleanups.push(function () {
      alive = false;
      timers.forEach(clearTimeout);
      timers.clear();
      if (observer) observer.disconnect();
      if (stepOrb) stepOrb.destroy();
      if (buildOrb) buildOrb.destroy();
      if (beamStart) beamStart.destroy();
      if (beamResult) beamResult.destroy();
    });
  }

  /* ── a section ── */

  function setup(root) {
    if (active.has(root)) return;
    var cleanups = [];
    root.querySelectorAll('[data-kx-orb]').forEach(function (host) {
      var orb = mountOrb(host, host.dataset.kxOrb, Number(host.dataset.kxOrbSize) || 20, isDarkBehind(host));
      if (orb) cleanups.push(function () { orb.destroy(); });
    });
    setupCounts(root, cleanups);
    root.querySelectorAll('[data-kx-demo]').forEach(function (demo) { setupDemo(demo, cleanups); });
    active.set(root, cleanups);
  }

  function teardown(root) {
    var cleanups = active.get(root);
    if (!cleanups) return;
    active.delete(root);
    cleanups.forEach(function (fn) { fn(); });
  }

  function each(root, fn) {
    if (root.matches && root.matches('[data-kx]')) fn(root);
    root.querySelectorAll('[data-kx]').forEach(fn);
  }

  /* The orb and beam scripts are deferred like this one and may come later in the page, so setup waits for
     DOMContentLoaded, which fires after every deferred script has run (deferred scripts run while the state is still
     `interactive`). `load` is the fallback for a script that arrives after it; setup is once per section either way. */
  function start() { each(document, setup); }
  if (document.readyState === 'complete') start();
  else {
    document.addEventListener('DOMContentLoaded', start);
    window.addEventListener('load', start);
  }

  document.addEventListener('shopify:section:load', function (event) { each(event.target, setup); });
  document.addEventListener('shopify:section:unload', function (event) { each(event.target, teardown); });
})();
