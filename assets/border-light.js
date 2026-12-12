/**
 * A light along an element's border (assets/border-light.css): `in1sBorderLight.attach(element)` answers its switch.
 * `on()` sends it across once and leaves a still tint, `off()` fades it out, `flash(ms)` shows it for that long and
 * `destroy()` takes it away. The element needs no markup of its own; the light is decoration, hidden from assistive
 * technology.
 */
(function () {
  'use strict';

  function attach(element) {
    var light = document.createElement('div');
    var timer = null;
    light.className = 'border-light';
    light.setAttribute('aria-hidden', 'true');
    element.setAttribute('data-border-light', '');
    element.appendChild(light);

    function on() {
      window.clearTimeout(timer);
      light.classList.add('is-on');
    }

    function off() {
      window.clearTimeout(timer);
      light.classList.remove('is-on');
    }

    return {
      on: on,
      off: off,
      flash: function (milliseconds) {
        on();
        timer = window.setTimeout(off, milliseconds);
      },
      destroy: function () {
        window.clearTimeout(timer);
        light.remove();
        element.removeAttribute('data-border-light');
      },
    };
  }

  window.in1sBorderLight = { attach: attach };
})();
