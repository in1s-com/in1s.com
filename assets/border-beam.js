/**
 * Border Beam's runtime, without React: switches a beam on and off and drives the breathing of a pulse beam. The look
 * itself is `border-beam.css`; this file only sets the attributes and custom properties that CSS reads.
 *
 * Ported from Border Beam (https://github.com/Jakubantalik/Libraries.dev, packages/border-beam, commit 371b324a):
 * `BorderBeam.tsx` (the attributes, the fade, the off-screen pause) and `pulseDriver.ts` (one shared loop at about
 * 30 fps). The oscillators below are `getPulseDriverConfig('pulse-inner', 'light', 2.3, 30, false, …)` frozen.
 *
 * MIT License, Copyright (c) 2026 Jakub Antalik. Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions: The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 */
(function () {
  /** Per beam name: `[property, from, to, period in s, delay in s, unit]` and the hue drift. Only pulse beams have one. */
  var PULSES = {
    'tool-result': {
      oscillators: [
        ['--bw1', 0.72, 1.308, 4.14, 0, ''],
        ['--bh1', 1.252, 0.762, 5.796, 0, ''],
        ['--bx1', -40, 36, 4.16, 0, 'px'],
        ['--by1', 22, -28, 4.16, 0, 'px'],
        ['--bw2', 1.28, 0.762, 5.06, 0, ''],
        ['--bh2', 0.776, 1.294, 3.726, 0, ''],
        ['--bx2', 32, -36, 4.888, 0, 'px'],
        ['--by2', -40, 26, 4.888, 0, 'px'],
        ['--bw3', 0.832, 1.322, 4.508, 0, ''],
        ['--bh3', 1.21, 0.72, 6.44, 0, ''],
        ['--bx3', -24, 40, 3.77, 0, 'px'],
        ['--by3', -34, 18, 3.77, 0, 'px'],
        ['--bgh', 0.78, 1.22, 5.5, 0, ''],
        ['--bop-tl', 0.55, 1, 2.6, 0, ''],
        ['--bop-tr', 0.55, 1, 3.432, 0.728, ''],
        ['--bop-bl', 0.55, 1, 2.184, 1.43, ''],
        ['--bop-br', 0.55, 1, 4.108, 2.158, ''],
      ],
      hue: { property: '--beam-hue', range: 360, period: 16 },
    },
  };

  var FRAME_INTERVAL = 1000 / 30 - 2;
  var TWO_PI = Math.PI * 2;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ── The shared breathing loop: every breathing beam on the page, one requestAnimationFrame ── */

  var breathing = new Set();
  var frameId = null;
  var lastFrame = 0;

  /** Cosine ease-in-out: 0 at phase 0 and 1, 1 at phase 0.5. */
  function pingPong(phase) {
    return (1 - Math.cos(TWO_PI * phase)) / 2;
  }

  function frame(timestamp) {
    frameId = window.requestAnimationFrame(frame);
    if (timestamp - lastFrame < FRAME_INTERVAL) return;
    lastFrame = timestamp;
    var seconds = timestamp / 1000;
    breathing.forEach(function (beam) {
      beam.pulse.oscillators.forEach(function (oscillator) {
        var value = oscillator[1] + (oscillator[2] - oscillator[1]) * pingPong((seconds - oscillator[4]) / oscillator[3]);
        beam.element.style.setProperty(oscillator[0] + '-' + beam.name, oscillator[5] === 'px' ? value.toFixed(2) + 'px' : value.toFixed(4));
      });
      var hue = beam.pulse.hue;
      beam.element.style.setProperty(hue.property + '-' + beam.name, (((seconds / hue.period) % 1) * hue.range).toFixed(2) + 'deg');
    });
  }

  function breathe(beam, on) {
    if (on) breathing.add(beam);
    else breathing.delete(beam);
    if (breathing.size > 0 && frameId === null) {
      lastFrame = 0;
      frameId = window.requestAnimationFrame(frame);
    } else if (breathing.size === 0 && frameId !== null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
  }

  /* ── One beam ── */

  /**
   * Gives `element` the beam `name` (a `[data-beam="name"]` block in `border-beam.css`). The beam starts off; `on()`
   * fades it in, `off()` fades it out, `flash(ms)` shows it for that long. It pauses while far off screen.
   */
  function attach(element, name) {
    var beam = { element: element, name: name, pulse: PULSES[name] || null };
    var lit = false;
    var onScreen = true;
    var flashTimer = null;
    var bloom = document.createElement('div');
    bloom.setAttribute('data-beam-bloom', '');
    bloom.setAttribute('aria-hidden', 'true');
    element.appendChild(bloom);
    element.setAttribute('data-beam', name);

    /** Breathes exactly while the beam shows, can be seen, and motion is allowed. */
    function sync() {
      var showing = lit || element.hasAttribute('data-fading');
      element.toggleAttribute('data-paused', lit && !onScreen);
      if (beam.pulse) breathe(beam, showing && onScreen && !reducedMotion.matches);
    }

    function on() {
      window.clearTimeout(flashTimer);
      lit = true;
      element.removeAttribute('data-fading');
      element.setAttribute('data-active', '');
      sync();
    }

    function off() {
      window.clearTimeout(flashTimer);
      if (!lit) return;
      lit = false;
      element.removeAttribute('data-active');
      element.setAttribute('data-fading', '');
      sync();
    }

    function flash(milliseconds) {
      on();
      flashTimer = window.setTimeout(off, milliseconds);
    }

    function onAnimationEnd(event) {
      if (event.target !== element || event.animationName.indexOf('fade-out') === -1) return;
      element.removeAttribute('data-fading');
      sync();
    }

    var observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(function (entries) { onScreen = entries[entries.length - 1].isIntersecting; sync(); }, { rootMargin: '256px' })
      : null;
    if (observer) observer.observe(element);
    element.addEventListener('animationend', onAnimationEnd);
    reducedMotion.addEventListener('change', sync);

    return {
      on: on,
      off: off,
      flash: flash,
      destroy: function () {
        window.clearTimeout(flashTimer);
        breathe(beam, false);
        if (observer) observer.disconnect();
        element.removeEventListener('animationend', onAnimationEnd);
        reducedMotion.removeEventListener('change', sync);
        ['data-beam', 'data-active', 'data-fading', 'data-paused'].forEach(function (attribute) { element.removeAttribute(attribute); });
        bloom.remove();
      },
    };
  }

  window.in1sBorderBeam = { attach: attach };
})();
