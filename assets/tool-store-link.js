/**
 * The app-link tool (sections/tool-store-link.liquid), two ways in: a visitor pastes a Google Play or App Store link
 * (tool `store-link`, the default tab), or describes an app that is not published yet with its name, a description, a
 * logo and screenshots (tool `app-details`, the tab `?mode=new`). The page asks the tools service to build a website
 * for that app, follows the build live and shows the result in a frame; both tabs share the progress, result and stop
 * screens.
 *
 * The contract is the tools service's `docs/api.md`: `POST {api}/jobs` (JSON for `store-link`, a multipart form for
 * `app-details`), then `GET {api}/jobs/{id}` every `poll_after_ms`. The job id is a capability, and so are the preview
 * and claim links: the id lives only in the address's fragment (`#job=`), and none of the three is logged, stored or
 * sent anywhere but to the service, the frame and the two links. Settings arrive as `data-*` attributes on the section
 * root, the words as the section's JSON block, so the owner edits every one of them in the theme editor.
 */
(function () {
  'use strict';

  var ROOT = '[data-tool-store-link]';
  var JOB_ID = /^[A-Za-z0-9_-]{43}$/;
  var JOB_HASH = /^#job=([^&]*)$/;
  /** The tab in the address (`?mode=new`) and the tool each tab asks for. */
  var MODE_PARAM = 'mode';
  var TOOLS = { link: 'store-link', new: 'app-details' };
  /** The checklist's placeholder rows before the first answer: each tool's own steps plus Core's five. */
  var SKELETON_ROWS = { link: 7, new: 6 };
  var MIN_POLL_MS = 1000;
  var DEFAULT_POLL_MS = 2500;
  var MAX_BACKOFF_MS = 15000;
  var MAX_LINK_LENGTH = 2048;
  var STORES = { 'play.google.com': 'google_play', 'apps.apple.com': 'app_store', 'itunes.apple.com': 'app_store' };
  var STEP_STATES = ['waiting', 'running', 'done', 'failed'];
  /** The orb shape (thinking-orbs.js) on each running step; a step not listed here gets `working`. */
  var STEP_ORBS = { find_app: 'searching', gather: 'connecting', check_files: 'solving', read: 'listening', design: 'shaping', writing: 'composing', building: 'weaving', checking: 'working' };
  /** How long the result's frame glows when a website is ready. */
  var RESULT_LIGHT_MS = 4000;
  /** The build's notices that it had no review to quote: no section, stand-in reviews marked as samples, or an empty section. */
  var NO_REVIEWS = ['reviews_section_removed', 'sample_reviews', 'reviews_section_kept'];
  /** The website's address: how long typing pauses before it is checked, and the shortest name. */
  var ADDRESS_PAUSE_MS = 400;
  var ADDRESS_MIN = 3;
  /** Answers that stop a build until the address is changed or emptied; with any other the closest free name is used. */
  var ADDRESS_REFUSED = ['taken', 'reserved', 'long', 'short', 'letters'];
  /** The failed-job codes whose words the request errors already own (the same meaning in both tables). */
  var SHARED_FAILURES = { busy_today: 'error_busy_today', unavailable: 'error_unavailable', internal: 'error_internal' };

  /**
   * The `app-details` caps, the tools service's own (Core's): checked here before anything is sent, so a visitor never
   * waits through an upload that is refused. Lengths are code points after trimming, as the service counts them.
   */
  var NAME_MAX = 120;
  var DESCRIPTION_MIN = 20;
  var DESCRIPTION_MAX = 1000;
  var PLATFORMS = ['ios', 'android'];
  var FILE_FIELDS = { logo: 1, screenshots: 6 };
  var MAX_FILE_BYTES = 8 * 1024 * 1024;
  var MAX_PIXELS = 25000000;
  var MAX_TOTAL_BYTES = 40 * 1024 * 1024;
  var IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
  var IMAGE_NAME = /\.(png|jpe?g|webp)$/i;
  /**
   * The tools service's own text cleaning (its `src/text/clean.ts`, `normalizeText`), ported so the page counts and sends
   * exactly what the service will judge: well-formed UTF-16, NFC, LF line ends, control and invisible characters dropped
   * (zero-width joiners stay: emoji sequences and Persian or Indic words need them), odd spaces made plain, spaces
   * collapsed inside lines, lines trimmed, at most one blank line.
   */
  var INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
  var ODD_SPACES = /[\t\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g;

  /** Lone surrogates as U+FFFD, as `String.prototype.toWellFormed` does where the browser has it. */
  function wellFormed(text) {
    if (typeof text.toWellFormed === 'function') return text.toWellFormed();
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        var next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          out += text.charAt(i) + text.charAt(i + 1);
          i++;
        } else {
          out += '\ufffd';
        }
      } else {
        out += code >= 0xdc00 && code <= 0xdfff ? '\ufffd' : text.charAt(i);
      }
    }
    return out;
  }

  function normalizeText(value) {
    return wellFormed(String(value || ''))
      .normalize('NFC')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u2028\u2029]/g, '\n')
      .replace(INVISIBLE, '')
      .replace(ODD_SPACES, ' ')
      .split('\n')
      .map(function (line) { return line.replace(/ {2,}/g, ' ').trim(); })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** A name is one line: the service joins its lines, as it does here. */
  function normalizeName(value) {
    return normalizeText(value).replace(/\s*\n\s*/g, ' ');
  }

  function characters(text) {
    return Array.from(text).length;
  }

  /** The image kind its first bytes say (PNG, JPEG or WebP, as the service judges a file), or null. */
  function imageKind(bytes) {
    var at = function (index, value) { return bytes[index] === value; };
    if (bytes.length >= 8 && at(0, 0x89) && at(1, 0x50) && at(2, 0x4e) && at(3, 0x47) && at(4, 0x0d) && at(5, 0x0a) && at(6, 0x1a) && at(7, 0x0a)) return 'png';
    if (bytes.length >= 3 && at(0, 0xff) && at(1, 0xd8) && at(2, 0xff)) return 'jpeg';
    if (bytes.length >= 12 && at(0, 0x52) && at(1, 0x49) && at(2, 0x46) && at(3, 0x46) && at(8, 0x57) && at(9, 0x45) && at(10, 0x42) && at(11, 0x50)) return 'webp';
    return null;
  }

  /** A file's first bytes; null when the browser cannot read a slice (the service still judges the bytes). */
  function readHead(file) {
    var head = file.slice(0, 12);
    if (typeof head.arrayBuffer === 'function') {
      return head.arrayBuffer().then(function (buffer) { return new Uint8Array(buffer); }, function () { return null; });
    }
    return Promise.resolve(null);
  }

  /** A browser's own claim about a file: its MIME type when it names one, else the name's extension. */
  function looksLikeImage(file) {
    var type = String(file.type || '').toLowerCase();
    return type !== '' ? IMAGE_TYPES.indexOf(type) !== -1 : IMAGE_NAME.test(file.name || '');
  }

  /** A file name for a message: in quotes, the middle cut when it is long. */
  function quotedName(name) {
    var text = String(name || '');
    var chars = Array.from(text);
    if (chars.length > 36) text = chars.slice(0, 22).join('') + '…' + chars.slice(-10).join('');
    return '“' + text + '”';
  }

  function fileSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  function parseBody(text) {
    var body = null;
    try { body = JSON.parse(text); } catch (error) { body = null; }
    return body && typeof body === 'object' ? body : null;
  }

  /** An `https:` address, or null: nothing the service answers reaches a frame, a link or an image otherwise. */
  function httpsUrl(value) {
    if (typeof value !== 'string' || value === '') return null;
    try {
      var url = new URL(value);
      return url.protocol === 'https:' ? url.href : null;
    } catch (error) {
      return null;
    }
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    var bytes = window.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = Array.prototype.map.call(bytes, function (b) { return (b + 0x100).toString(16).slice(1); }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function jobIdFromHash() {
    var match = JOB_HASH.exec(window.location.hash);
    return match ? match[1] : null;
  }

  function addressWithoutHash() {
    return window.location.pathname + window.location.search;
  }

  function minutesAndSeconds(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var seconds = total % 60;
    return Math.floor(total / 60) + ':' + (seconds < 10 ? '0' : '') + seconds;
  }

  /** A moment from the service (ISO 8601, UTC) in the visitor's own time zone; the date only when it is not today. */
  function localTime(iso) {
    var date = new Date(iso);
    if (typeof iso !== 'string' || isNaN(date.getTime())) return null;
    var options = { hour: 'numeric', minute: '2-digit' };
    if (date.toDateString() !== new Date().toDateString()) {
      options.weekday = 'short';
      options.day = 'numeric';
      options.month = 'short';
    }
    try {
      return new Intl.DateTimeFormat(undefined, options).format(date);
    } catch (error) {
      return date.toLocaleString();
    }
  }

  function readJson(response) {
    return response.text().then(function (text) {
      return { status: response.status, body: parseBody(text), retryAfter: response.headers.get('Retry-After') };
    });
  }

  /** The visitor's time zone as the browser names it, which their website starts in; null when it names none. */
  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch (error) {
      return null;
    }
  }

  function modeFromAddress() {
    var params = new URLSearchParams(window.location.search);
    return params.get(MODE_PARAM) === 'new' ? 'new' : 'link';
  }

  function setup(root) {
    var apiBase = (root.getAttribute('data-api-base') || '').trim().replace(/\/+$/, '');
    var siteKey = (root.getAttribute('data-site-key') || '').trim();
    var actions = {
      link: root.getAttribute('data-action') || 'tool-store-link',
      new: root.getAttribute('data-action-new') || 'tool-app-details',
    };
    var words = {};
    try { words = JSON.parse(root.querySelector('[data-tool-text]').textContent) || {}; } catch (error) { words = {}; }

    var form = root.querySelector('[data-tool-form]');
    var tabList = root.querySelector('[data-tool-tabs]');
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-tool-tab]'));
    var panels = Array.prototype.slice.call(root.querySelectorAll('[data-tool-panel]'));
    var links = root.querySelector('[data-tool-links]');
    var nameInput = root.querySelector('[data-tool-name]');
    var description = root.querySelector('[data-tool-description]');
    var count = root.querySelector('[data-tool-count]');
    var fileInputs = {};
    var fileLists = {};
    var dropZones = {};
    Object.keys(FILE_FIELDS).forEach(function (field) {
      fileInputs[field] = root.querySelector('[data-tool-file="' + field + '"]');
      fileLists[field] = root.querySelector('[data-tool-files="' + field + '"]');
      dropZones[field] = root.querySelector('[data-tool-drop="' + field + '"]');
    });
    var upload = root.querySelector('[data-tool-upload]');
    var uploadBar = root.querySelector('[data-tool-upload-bar]');
    var uploadText = root.querySelector('[data-tool-upload-text]');
    var live = root.querySelector('[data-tool-live]');
    var platforms = root.querySelector('[data-tool-platforms]');
    var address = root.querySelector('[data-tool-address]');
    var addressInput = root.querySelector('[data-tool-address-input]');
    var addressMessage = root.querySelector('[data-tool-address-message]');
    var ownership = form.querySelector('input[name="ownership"]');
    var build = root.querySelector('[data-tool-build]');
    var buildText = root.querySelector('[data-tool-build-text]');
    var buildLabel = buildText.textContent;
    var wait = root.querySelector('[data-tool-wait]');
    var formError = root.querySelector('[data-tool-form-error]');
    var formMeta = root.querySelector('[data-tool-form-meta]');
    var botSlot = root.querySelector('[data-tool-bot]');
    var stepsList = root.querySelector('[data-tool-steps]');
    var elapsed = root.querySelector('[data-tool-elapsed]');
    var reconnecting = root.querySelector('[data-tool-reconnecting]');
    var frameWrap = root.querySelector('[data-tool-frame-wrap]');
    var frame = root.querySelector('[data-tool-frame]');
    var keeps = Array.prototype.slice.call(root.querySelectorAll('[data-tool-keep]'));
    var resultAddress = root.querySelector('[data-tool-result-address]');
    var readyItems = Array.prototype.slice.call(root.querySelectorAll('[data-tool-ready]'));
    var open = root.querySelector('[data-tool-open]');
    var expires = root.querySelector('[data-tool-expires]');
    var stopHeading = root.querySelector('[data-tool-stop-heading]');
    var stopText = root.querySelector('[data-tool-stop-text]');
    var stopMeta = root.querySelector('[data-tool-stop-meta]');
    var picks = root.querySelector('[data-tool-picks]');
    var retry = root.querySelector('[data-tool-retry]');

    var state = {
      screen: 'start',
      mode: 'link',
      /** The images the visitor added, by field: `{file, url}` each, `url` an object URL for the preview. */
      files: { logo: [], screenshots: [] },
      /** Images still being checked, by field, so two quick adds cannot pass the count between them. */
      checking: { logo: 0, screenshots: 0 },
      /** Bumped when the images are cleared, so a check still running then cannot put its image back. */
      fileBatch: 0,
      /** Build was pressed while images were still being checked: the build starts once they are. */
      submitAfterChecks: false,
      /** The last quarter of the upload said to screen readers. 0% is never said: "starting" was said in the same tick, and a polite region may read only the second. */
      announcedUpload: 0,
      /** The logo's preview, shown as the app's icon while its build runs (the service has no icon for it). */
      localIcon: null,
      upload: null,
      botAction: null,
      busy: false,
      jobId: null,
      generation: 0,
      pollMs: DEFAULT_POLL_MS,
      failures: 0,
      inFlight: null,
      pollTimer: null,
      clockTimer: null,
      countdownTimer: null,
      blockedUntil: 0,
      retryNotBefore: 0,
      startedAt: 0,
      botWidget: null,
      botToken: null,
      waitingForBot: false,
      clientKey: null,
      clientKeyFor: null,
      /** The address box: where its check stands (`data-state`), the check's timer and request, and the answers so far. */
      address: 'empty',
      /** The name judged last; null when the box must be judged again. */
      addressName: null,
      addressTimer: null,
      addressCheck: null,
      addressAnswers: {},
      view: 'desktop',
    };

    /** A setting's words; an empty error or failure message falls back to the generic one, any other word to ''. */
    function t(key, values) {
      var isError = key.indexOf('error_') === 0 || key.indexOf('fail_') === 0;
      var text = typeof words[key] === 'string' && words[key] !== '' ? words[key] : (isError ? (words.error_generic || '') : '');
      if (values) {
        Object.keys(values).forEach(function (name) { text = text.split('{' + name + '}').join(values[name]); });
      }
      return text;
    }

    /* ── Effects: a light round the start screen and the ready website, an orb on the busy button and the running step ── */

    /** Each is optional: without its script, or without a canvas, the tool keeps its plain spinner and shows no light. */
    var startLight = window.in1sBorderLight ? window.in1sBorderLight.attach(root) : null;
    var resultLight = window.in1sBorderLight ? window.in1sBorderLight.attach(frameWrap) : null;
    var buildOrb = createOrb();
    var stepOrb = createOrb();
    placeOrb(buildOrb, build.querySelector('.tool__spinner'), 'working');

    function createOrb() {
      if (!window.in1sThinkingOrbs) return null;
      var canvas = document.createElement('canvas');
      if (!canvas.getContext || !canvas.getContext('2d')) return null;
      canvas.className = 'tool-orb';
      canvas.setAttribute('aria-hidden', 'true');
      return { canvas: canvas, host: null, orb: window.in1sThinkingOrbs.mount(canvas, { state: 'working', size: 20 }) };
    }

    /** Moves the orb into `host` (or out of the page for null) with that shape, its ink matched to what is behind it. */
    function placeOrb(effect, host, shape) {
      if (!effect) return;
      if (effect.host !== host) {
        if (effect.host) effect.host.classList.remove('has-orb');
        if (host) {
          host.appendChild(effect.canvas);
          host.classList.add('has-orb');
        } else {
          effect.canvas.remove();
        }
        effect.host = host;
      }
      if (host) effect.orb.set({ state: shape, dark: isDarkBehind(host) });
    }

    /** Whether the first painted background at or above `element` is dark; transparent ones are looked through. */
    function isDarkBehind(element) {
      for (var node = element; node && node.nodeType === 1; node = node.parentElement) {
        var channels = (window.getComputedStyle(node).backgroundColor.match(/[\d.]+/g) || []).map(Number);
        if (channels.length < 3 || (channels.length > 3 && channels[3] === 0)) continue;
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] < 128;
      }
      return false;
    }

    function syncStepOrb() {
      var row = stepsList.querySelector('.tool-step.is-running');
      placeOrb(stepOrb, row ? row.querySelector('.tool-step__mark') : null, row ? (STEP_ORBS[row.dataset.step] || 'working') : 'working');
    }

    function syncStartLight() {
      if (!startLight) return;
      if (state.screen === 'start') startLight.on();
      else startLight.off();
    }

    /* ── Screens ── */

    function show(screen, focus) {
      state.screen = screen;
      root.querySelectorAll('[data-tool-screen]').forEach(function (element) {
        var active = element.getAttribute('data-tool-screen') === screen;
        element.hidden = !active;
        element.classList.toggle('is-entering', active);
      });
      syncStartLight();
      if (screen === 'start') ensureBot();
      var current = root.querySelector('[data-tool-screen="' + screen + '"]');
      if (focus === false) return;
      var target = focus || current.querySelector('[data-tool-focus]');
      if (target) target.focus({ preventScroll: true });
      var top = root.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.4) root.scrollIntoView({ block: 'start' });
    }

    function setApp(app) {
      var name = app && typeof app.name === 'string' ? app.name : '';
      if (!name) return;
      var icon = httpsUrl(app.icon) || state.localIcon;
      root.querySelectorAll('[data-tool-app]').forEach(function (element) {
        element.querySelector('[data-tool-app-name]').textContent = name;
        var image = element.querySelector('[data-tool-app-icon]');
        if (icon && image.getAttribute('src') !== icon) {
          image.onerror = function () { image.hidden = true; };
          image.src = icon;
        }
        image.hidden = !icon;
        element.hidden = false;
      });
    }

    function clearApp() {
      root.querySelectorAll('[data-tool-app]').forEach(function (element) {
        element.hidden = true;
        element.querySelector('[data-tool-app-name]').textContent = '';
        var image = element.querySelector('[data-tool-app-icon]');
        image.removeAttribute('src');
        image.hidden = true;
      });
    }

    /* ── Start: the two tabs ── */

    /**
     * Shows a tab: its fields, its lead and its ownership words. `address` writes it to the address (`?mode=new`, or
     * no `mode` for the store-link tab) so it can be linked; the security check is made again for the tab's action.
     */
    function setMode(mode, address) {
      var next = mode === 'new' ? 'new' : 'link';
      state.mode = next;
      tabs.forEach(function (tab) {
        var selected = tab.getAttribute('data-tool-tab') === next;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
      });
      panels.forEach(function (panel) { panel.hidden = panel.getAttribute('data-tool-panel') !== next; });
      root.querySelectorAll('[data-tool-mode-only]').forEach(function (element) {
        element.hidden = element.getAttribute('data-tool-mode-only') !== next;
      });
      if (address) {
        var params = new URLSearchParams(window.location.search);
        if (next === 'new') params.set(MODE_PARAM, 'new');
        else params.delete(MODE_PARAM);
        var query = params.toString();
        window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
      }
    }

    function selectTab(mode, focus) {
      if (state.busy) return;
      var changed = mode !== state.mode;
      setMode(mode, true);
      if (changed) {
        state.submitAfterChecks = false;
        wait.textContent = '';
        clearMessage();
        if (state.screen === 'start') ensureBot();
      }
      if (focus) {
        var tab = tabs.filter(function (element) { return element.getAttribute('data-tool-tab') === state.mode; })[0];
        if (tab) tab.focus();
      }
    }

    /** Arrow keys move between the tabs (and select them), Home and End go to the first and the last. */
    function onTabKey(event) {
      var index = tabs.indexOf(event.target);
      if (index === -1) return;
      var rtl = window.getComputedStyle(tabList).direction === 'rtl';
      var next = null;
      if (event.key === 'ArrowRight') next = index + (rtl ? -1 : 1);
      else if (event.key === 'ArrowLeft') next = index + (rtl ? 1 : -1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next === null) return;
      event.preventDefault();
      next = (next + tabs.length) % tabs.length;
      selectTab(tabs[next].getAttribute('data-tool-tab'), true);
    }

    function activePanel() {
      return panels.filter(function (panel) { return panel.getAttribute('data-tool-panel') === state.mode; })[0] || form;
    }

    /** The control to give back the focus to when the form is shown again. */
    function firstField() {
      return state.mode === 'new' ? nameInput : links;
    }

    /* ── Start: the form, its checks and its messages ── */

    /** Words for screen readers only, in the form's polite live region. */
    function announce(text) {
      live.textContent = text;
    }

    function setBusy(busy) {
      if (busy && !state.busy) announce(t('starting'));
      state.busy = busy;
      build.classList.toggle('is-busy', busy);
      buildText.textContent = busy ? t('starting') : buildLabel;
      form.setAttribute('aria-busy', busy ? 'true' : 'false');
      tabs.forEach(function (tab) { tab.setAttribute('aria-disabled', busy ? 'true' : 'false'); });
      syncBuild();
    }

    function syncBuild() {
      var blocked = state.busy || Date.now() < state.blockedUntil;
      build.setAttribute('aria-disabled', blocked ? 'true' : 'false');
    }

    /** The message under the form; `field` is marked as the one at fault and, unless `keepFocus`, takes the focus. */
    function showFormError(message, meta, field, keepFocus) {
      formError.textContent = message || '';
      formMeta.textContent = meta || '';
      [links, nameInput, description, fileInputs.logo, fileInputs.screenshots].forEach(function (input) {
        if (input) input.setAttribute('aria-invalid', field === input ? 'true' : 'false');
      });
      if (field && !keepFocus) focusField(field);
    }

    /** A full image field's input is out of the tab order, so its first Remove button takes the focus instead. */
    function focusField(field) {
      var target = field;
      if (field.disabled) {
        var drop = field.closest('[data-tool-drop]');
        target = (drop && drop.querySelector('[data-tool-remove]')) || null;
      }
      if (target) target.focus();
    }

    function clearFormError() {
      stopCountdown();
      showFormError('', '', null);
    }

    /** Clears the message, unless it is a Retry-After countdown still running: that stays until it has run out. */
    function clearMessage() {
      if (Date.now() >= state.blockedUntil) showFormError('', '', null);
    }

    function storeName(key) {
      return t(key === 'google_play' ? 'store_google_play' : 'store_app_store');
    }

    /** The links box read into the service's `inputs`, or the reason it cannot be sent. */
    function readLinks() {
      var parts = links.value.split(/[\s,]+/).filter(Boolean);
      if (parts.length === 0) return { error: t('missing_link') };
      if (parts.length > 2) return { error: t('too_many_links') };
      var inputs = {};
      for (var i = 0; i < parts.length; i++) {
        var link = /^[a-z][a-z0-9+.-]*:/i.test(parts[i]) ? parts[i] : 'https://' + parts[i];
        var store = null;
        try {
          var url = new URL(link);
          if (url.protocol === 'https:' || url.protocol === 'http:') store = STORES[url.hostname.toLowerCase().replace(/^www\./, '')] || null;
        } catch (error) {
          store = null;
        }
        if (!store) return { error: t('bad_link') };
        if (inputs[store]) return { error: t('same_store') };
        if (link.length > MAX_LINK_LENGTH) return { error: t('field_link_too_long', { store: storeName(store) }) };
        inputs[store] = link;
      }
      return { inputs: inputs };
    }

    /** The store-link tab's request, or the reason it cannot be sent and the field at fault. */
    function readLinkRequest() {
      var read = readLinks();
      if (read.error) return { error: read.error, field: links };
      return { request: { tool: TOOLS.link, inputs: read.inputs, wanted: wanted(), ownership: true } };
    }

    /** The "not published yet" tab's request, checked as the service checks it, or the first reason it cannot be sent. */
    function readDetailsRequest() {
      var name = normalizeName(nameInput.value);
      if (name === '') return { error: t('name_missing'), field: nameInput };
      if (characters(name) > NAME_MAX) return { error: t('name_too_long', { max: String(NAME_MAX) }), field: nameInput };
      var text = normalizeText(description.value);
      if (text === '') return { error: t('description_missing'), field: description };
      if (characters(text) < DESCRIPTION_MIN) return { error: t('description_too_short', { min: String(DESCRIPTION_MIN) }), field: description };
      if (characters(text) > DESCRIPTION_MAX) return { error: t('description_too_long', { max: String(DESCRIPTION_MAX) }), field: description };
      if (checkingImages()) return { waitForChecks: true };
      if (state.files.logo.length === 0) return { error: t('error_logo_missing'), field: fileInputs.logo };
      if (totalBytes() > MAX_TOTAL_BYTES) return { error: t('error_files_total'), field: fileInputs.screenshots };
      var ticked = Array.prototype.map.call(activePanel().querySelectorAll('input[name="platforms"]:checked'), function (input) { return input.value; });
      return {
        request: {
          tool: TOOLS.new,
          inputs: { name: name, description: text, platforms: PLATFORMS.filter(function (platform) { return ticked.indexOf(platform) !== -1; }) },
          wanted: wanted(),
          ownership: true,
          files: { logo: state.files.logo[0].file, screenshots: state.files.screenshots.map(function (entry) { return entry.file; }) },
        },
      };
    }

    /** The ticked features of the shown tab; null when the tab offers none, so the service keeps every feature. */
    function wanted() {
      var inputs = root.querySelectorAll('[data-tool-features="' + state.mode + '"] input[name="wanted"]');
      if (inputs.length === 0) return null;
      return Array.prototype.filter.call(inputs, function (input) { return input.checked; }).map(function (input) { return input.value; });
    }

    function checkingImages() {
      return state.checking.logo > 0 || state.checking.screenshots > 0;
    }

    function onSubmit(event) {
      event.preventDefault();
      startBuild();
    }

    function startBuild() {
      if (state.busy || Date.now() < state.blockedUntil) return;
      clearFormError();
      var read = state.mode === 'new' ? readDetailsRequest() : readLinkRequest();
      if (read.request) {
        var name = settleAddress();
        if (name !== '' && ADDRESS_REFUSED.indexOf(state.address) !== -1) read = { error: addressMessage.textContent, field: addressInput };
        else if (name !== '') read.request.subdomain = name;
      }
      if (read.waitForChecks) {
        state.submitAfterChecks = true;
        wait.textContent = t('checking_images');
        return;
      }
      if (read.error !== undefined) {
        showFormError(read.error, '', read.field);
        return;
      }
      if (!ownership.checked) {
        showFormError(t('ownership_missing'), '', ownership);
        return;
      }
      if (!window.turnstile || state.botWidget === null) {
        showFormError(t('bot_unavailable'), '', null);
        return;
      }
      setBusy(true);
      if (state.botToken) {
        send(read.request);
        return;
      }
      state.waitingForBot = read.request;
      wait.textContent = t('bot_waiting');
    }

    /** What makes two submits the same request: the fields, and each file by its name, size and time. */
    function signature(request) {
      var files = request.files ? [request.files.logo].concat(request.files.screenshots).map(function (file) {
        return [file.name, file.size, file.lastModified].join(':');
      }) : null;
      return JSON.stringify({ tool: request.tool, inputs: request.inputs, wanted: request.wanted, subdomain: request.subdomain, files: files });
    }

    /** The same request after a lost answer keeps its `client_key`, so the service gives back the job it may have made. */
    function clientKeyFor(request) {
      var key = signature(request);
      if (state.clientKey === null || state.clientKeyFor !== key) {
        state.clientKey = uuid();
        state.clientKeyFor = key;
      }
      return state.clientKey;
    }

    /** What the service may not know yet: sent when there is something to send, and left out of a second try. */
    function extras(request) {
      var fields = {};
      var zone = timeZone();
      if (zone !== null) fields.timezone = zone;
      if (request.subdomain) fields.subdomain = request.subdomain;
      return fields;
    }

    /** `store-link`: the JSON body. */
    function postJson(request, token, key, extra) {
      var body = { tool: request.tool, inputs: request.inputs, ownership: true, bot_token: token, client_key: key };
      if (request.wanted !== null) body.wanted = request.wanted;
      Object.keys(extra).forEach(function (name) { body[name] = extra[name]; });
      return fetch(apiBase + '/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      }).then(readJson);
    }

    /**
     * `app-details`: the multipart form, the fields first and the files after them, as the service requires. Sent with
     * XMLHttpRequest, the one browser API that reports an upload's progress; the browser writes the boundary.
     */
    function postForm(request, token, key, extra) {
      return new Promise(function (resolve, reject) {
        var body = new FormData();
        body.append('tool', request.tool);
        body.append('inputs', JSON.stringify(request.inputs));
        body.append('ownership', 'true');
        body.append('bot_token', token);
        body.append('client_key', key);
        if (request.wanted !== null) {
          if (request.wanted.length === 0) body.append('wanted[]', '');
          request.wanted.forEach(function (name) { body.append('wanted[]', name); });
        }
        Object.keys(extra).forEach(function (name) { body.append(name, extra[name]); });
        body.append('logo', request.files.logo, request.files.logo.name);
        request.files.screenshots.forEach(function (file) { body.append('screenshots', file, file.name); });

        var xhr = new XMLHttpRequest();
        state.upload = xhr;
        xhr.open('POST', apiBase + '/jobs');
        xhr.withCredentials = false;
        xhr.upload.addEventListener('progress', function (event) {
          if (event.lengthComputable && event.total > 0) showUpload(event.loaded / event.total);
        });
        xhr.upload.addEventListener('load', function () { showUpload(1); });
        xhr.addEventListener('load', function () {
          state.upload = null;
          resolve({ status: xhr.status, body: parseBody(xhr.responseText), retryAfter: xhr.getResponseHeader('Retry-After') });
        });
        ['error', 'abort', 'timeout'].forEach(function (name) {
          xhr.addEventListener(name, function () {
            state.upload = null;
            reject(new Error(name));
          });
        });
        showUpload(0);
        xhr.send(body);
      });
    }

    function showUpload(fraction) {
      var percent = Math.max(0, Math.min(100, Math.round(fraction * 100)));
      upload.hidden = false;
      uploadBar.value = percent;
      uploadText.textContent = t('uploading', { percent: String(percent) });
      var quarter = Math.floor(percent / 25) * 25;
      if (quarter > state.announcedUpload) {
        state.announcedUpload = quarter;
        announce(uploadText.textContent);
      }
    }

    function hideUpload() {
      state.announcedUpload = 0;
      upload.hidden = true;
      uploadBar.value = 0;
      uploadText.textContent = '';
    }

    function send(request) {
      var generation = ++state.generation;
      var token = state.botToken;
      state.botToken = null;
      state.waitingForBot = false;
      wait.textContent = '';
      var key = clientKeyFor(request);
      state.localIcon = request.files && state.files.logo.length ? state.files.logo[0].url : null;
      var post = request.files ? postForm : postJson;
      var extra = extras(request);

      post(request, token, key, extra)
        .then(function (answer) {
          // A service that does not know one of the extra fields yet refuses the whole request, before it spends the bot
          // token: sent again without them.
          var refused = Object.keys(extra).length > 0 && answer.status === 400 && answer.body && answer.body.error === 'bad_request';
          return refused && generation === state.generation ? post(request, token, key, {}) : answer;
        })
        .then(function (answer) {
          if (generation !== state.generation) return;
          hideUpload();
          var id = answer.body && answer.body.id;
          if ((answer.status === 200 || answer.status === 202) && typeof id === 'string' && JOB_ID.test(id)) {
            state.clientKey = null;
            forgetAddresses();
            setBusy(false);
            window.history.replaceState(historyState(request.wanted), '', addressWithoutHash() + '#job=' + id);
            follow(id, answer.body.poll_after_ms);
            return;
          }
          state.clientKey = null;
          resetBot();
          setBusy(false);
          showRequestError(answer);
        })
        .catch(function () {
          if (generation !== state.generation) return;
          hideUpload();
          resetBot();
          setBusy(false);
          showFormError(t('error_network'), '', null);
        });
    }

    /* ── Start: the website's address, checked as it is typed ── */

    /** The name as an address holds it: small letters, digits and single hyphens, accents folded away. */
    function cleanAddress(value) {
      return String(value || '')
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[\s_.]+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-{2,}/g, '-')
        .replace(/^-/, '');
    }

    /** The name as it is judged, checked and sent: without the hyphen a second word may still follow. */
    function addressName() {
      return cleanAddress(addressInput.value).replace(/-$/, '');
    }

    /** The domain every address ends in, or '' when the section names none. */
    function addressDomain() {
      return (address.getAttribute('data-domain') || '').trim().replace(/^\.+/, '');
    }

    function fullAddress(name) {
      return name + '.' + addressDomain();
    }

    /** Shows where the name judged last stands: the mark and the line's colour follow `data-state`, the words are said politely. */
    function setAddress(next) {
      state.address = next;
      address.setAttribute('data-state', next);
      addressInput.setAttribute('aria-invalid', ADDRESS_REFUSED.indexOf(next) !== -1 && next !== 'short' ? 'true' : 'false');
      addressMessage.textContent = next === 'empty' ? '' : t('address_' + next, { address: fullAddress(state.addressName) });
    }

    function stopAddressCheck() {
      window.clearTimeout(state.addressTimer);
      if (state.addressCheck) state.addressCheck.abort();
      state.addressCheck = null;
    }

    /** Typing: the box keeps only what an address can hold (the caret stays where it was), then the name is judged. */
    function onAddressInput() {
      var typed = addressInput.value;
      var text = cleanAddress(typed);
      if (text !== typed) {
        var caret = cleanAddress(typed.slice(0, addressInput.selectionStart || 0)).length;
        addressInput.value = text;
        if (document.activeElement === addressInput) addressInput.setSelectionRange(caret, caret);
      }
      judgeAddress(addressName(), typed);
    }

    /** Text an input method is still composing is left alone, and nothing is said about it until it is done. */
    function onAddressComposing() {
      stopAddressCheck();
      state.addressName = null;
      setAddress('empty');
    }

    /** The box as it is sent: cleaned, without a last hyphen, and judged when that changed it. */
    function settleAddress() {
      var typed = addressInput.value;
      var name = addressName();
      if (name !== typed) addressInput.value = name;
      if (name !== state.addressName) judgeAddress(name, typed);
      return name;
    }

    function judgeAddress(name, typed) {
      stopAddressCheck();
      state.addressName = name;
      if (name === '') return setAddress(typed.trim() === '' ? 'empty' : 'letters');
      if (name.split('-').length > 2) return setAddress('long');
      if (name.length < ADDRESS_MIN) return setAddress('short');
      if (state.addressAnswers[name]) return setAddress(state.addressAnswers[name]);
      setAddress('checking');
      state.addressTimer = window.setTimeout(function () { checkAddress(name); }, ADDRESS_PAUSE_MS);
    }

    /** Asks whether the name is free. No clear answer is no refusal: the build goes on, and a taken name becomes the closest free one. */
    function checkAddress(name) {
      var url = (address.getAttribute('data-check-url') || '').trim().replace('{address}', encodeURIComponent(fullAddress(name)));
      if (url === '' || addressDomain() === '') return setAddress('unchecked');
      var check = new AbortController();
      state.addressCheck = check;
      fetch(url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: check.signal })
        .then(readJson)
        .then(function (answer) {
          if (state.addressCheck !== check) return;
          state.addressCheck = null;
          var body = answer.status === 200 && answer.body ? answer.body : {};
          var said = body.isAvailable === true ? 'free' : body.reason === 'taken' || body.reason === 'reserved' ? body.reason : null;
          if (said !== null) state.addressAnswers[name] = said;
          setAddress(said || 'unchecked');
        })
        .catch(function () {
          if (state.addressCheck !== check) return;
          state.addressCheck = null;
          setAddress('unchecked');
        });
    }

    /** After a build the answers so far are old: this visitor's own website may hold the name now. */
    function forgetAddresses() {
      stopAddressCheck();
      state.addressAnswers = {};
      state.addressName = null;
    }

    /* ── Start: the images of the "not published yet" tab ── */

    function totalBytes() {
      return state.files.logo.concat(state.files.screenshots).reduce(function (sum, entry) { return sum + entry.file.size; }, 0);
    }

    /**
     * One image checked as the service will check it: the type the browser names, the size, the bytes, then the
     * picture itself (it must open, and stay within 25 megapixels). Resolves `{entry}` or `{error}`.
     */
    function checkImage(file, field) {
      var named = quotedName(file.name);
      if (!looksLikeImage(file)) return Promise.resolve({ error: t('error_file_type', { file: named }) });
      if (file.size === 0) return Promise.resolve({ error: t('error_file_unreadable', { file: named }) });
      if (file.size > MAX_FILE_BYTES) return Promise.resolve({ error: t('error_file_too_large', { file: named }) });
      return readHead(file).then(function (bytes) {
        if (bytes !== null && imageKind(bytes) === null) return { error: t('error_file_type', { file: named }) };
        return new Promise(function (resolve) {
          var url = URL.createObjectURL(file);
          var image = new Image();
          image.onload = function () {
            if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) {
              URL.revokeObjectURL(url);
              resolve({ error: t('error_file_pixels', { file: named }) });
              return;
            }
            // The total is judged once the image is known good, against what is kept by then (a logo replaces the last).
            var kept = totalBytes() - (field === 'logo' && state.files.logo.length ? state.files.logo[0].file.size : 0);
            if (kept + file.size > MAX_TOTAL_BYTES) {
              URL.revokeObjectURL(url);
              resolve({ error: t('error_files_total') });
              return;
            }
            resolve({ entry: { file: file, url: url } });
          };
          image.onerror = function () {
            URL.revokeObjectURL(url);
            resolve({ error: t('error_file_unreadable', { file: named }) });
          };
          image.src = url;
        });
      });
    }

    /** Images chosen or dropped: checked one by one in order; the first refusal is said, the rest are still added. */
    function addFiles(field, list) {
      if (state.busy || !FILE_FIELDS[field]) return;
      var files = Array.prototype.slice.call(list || []);
      if (files.length === 0) return;
      clearMessage();
      var refusals = [];
      if (field === 'logo') {
        files = files.slice(0, 1);
      } else {
        var room = Math.max(0, FILE_FIELDS.screenshots - state.files.screenshots.length - state.checking.screenshots);
        if (files.length > room) {
          refusals.push(t('error_too_many_files'));
          files = files.slice(0, room);
        }
      }
      state.checking[field] += files.length;
      var batch = state.fileBatch;
      var chain = Promise.resolve();
      files.forEach(function (file) {
        chain = chain.then(function () { return checkImage(file, field); }).then(function (outcome) {
          if (batch !== state.fileBatch) {
            if (outcome.entry) URL.revokeObjectURL(outcome.entry.url);
            return;
          }
          state.checking[field]--;
          if (outcome.error) {
            refusals.unshift(outcome.error);
            return;
          }
          if (field === 'logo') state.files.logo.forEach(function (entry) { URL.revokeObjectURL(entry.url); });
          if (field === 'logo') state.files.logo = [outcome.entry];
          else state.files.screenshots.push(outcome.entry);
          renderFiles(field);
        });
      });
      chain.then(function () {
        if (batch !== state.fileBatch) return;
        if (refusals.length && state.screen === 'start') {
          state.submitAfterChecks = false;
          wait.textContent = '';
          showFormError(refusals[0], '', fileInputs[field], true);
        }
        if (state.submitAfterChecks && !checkingImages()) {
          state.submitAfterChecks = false;
          wait.textContent = '';
          if (state.screen === 'start' && state.mode === 'new') startBuild();
        }
      });
    }

    function removeFile(field, index) {
      if (state.busy) return;
      var entry = state.files[field][index];
      if (!entry) return;
      URL.revokeObjectURL(entry.url);
      state.files[field].splice(index, 1);
      clearMessage();
      renderFiles(field);
      var buttons = fileLists[field].querySelectorAll('[data-tool-remove]');
      var next = buttons[Math.min(index, buttons.length - 1)];
      (next || fileInputs[field]).focus();
    }

    function clearFiles() {
      state.fileBatch++;
      state.submitAfterChecks = false;
      Object.keys(FILE_FIELDS).forEach(function (field) {
        state.checking[field] = 0;
        state.files[field].forEach(function (entry) { URL.revokeObjectURL(entry.url); });
        state.files[field] = [];
        renderFiles(field);
      });
      state.localIcon = null;
    }

    /** A field's list of previews; the drop zone gives way (and its input leaves the tab order) once the field is full. */
    function renderFiles(field) {
      var list = fileLists[field];
      var entries = state.files[field];
      list.textContent = '';
      entries.forEach(function (entry, index) {
        var item = document.createElement('li');
        item.className = 'tool-file';
        var image = document.createElement('img');
        image.className = 'tool-file__thumb';
        image.alt = '';
        image.src = entry.url;
        var text = document.createElement('span');
        text.className = 'tool-file__text';
        var name = document.createElement('span');
        name.className = 'tool-file__name';
        name.textContent = entry.file.name;
        var size = document.createElement('span');
        size.className = 'tool-file__size';
        size.textContent = fileSize(entry.file.size);
        text.appendChild(name);
        text.appendChild(size);
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'tool-file__remove';
        remove.setAttribute('data-tool-remove', field);
        remove.setAttribute('data-index', String(index));
        remove.setAttribute('aria-label', t('remove_label') + ' ' + entry.file.name);
        remove.innerHTML = '<span class="tool-file__x" aria-hidden="true"></span><span class="tool-file__remove-text" aria-hidden="true"></span>';
        remove.lastChild.textContent = t('remove_label');
        item.appendChild(image);
        item.appendChild(text);
        item.appendChild(remove);
        list.appendChild(item);
      });
      list.hidden = entries.length === 0;
      var full = entries.length >= FILE_FIELDS[field];
      dropZones[field].classList.toggle('is-full', full);
      fileInputs[field].disabled = full;
    }

    function onFileChange(event) {
      var field = event.target.getAttribute('data-tool-file');
      addFiles(field, event.target.files);
      event.target.value = '';
    }

    function hasFiles(event) {
      var types = event.dataTransfer && event.dataTransfer.types;
      return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
    }

    /** A drop zone takes files dragged onto it; anywhere else on the form tab a dropped file is ignored, not opened. */
    function onDrag(event) {
      if (!hasFiles(event) || state.screen !== 'start' || state.mode !== 'new') return;
      event.preventDefault();
      var zone = event.target.closest ? event.target.closest('[data-tool-drop]') : null;
      var field = zone && root.contains(zone) && !zone.classList.contains('is-full') ? zone.getAttribute('data-tool-drop') : null;
      if (event.dataTransfer) event.dataTransfer.dropEffect = field ? 'copy' : 'none';
      Object.keys(dropZones).forEach(function (name) {
        dropZones[name].classList.toggle('is-dragging', event.type !== 'drop' && event.type !== 'dragleave' && name === field);
      });
      if (event.type === 'drop' && field) addFiles(field, event.dataTransfer.files);
    }

    function onDragEnd() {
      Object.keys(dropZones).forEach(function (name) { dropZones[name].classList.remove('is-dragging'); });
    }

    /** The description's character count, as the service counts them; it says the minimum until it is reached. */
    function updateCount() {
      var length = characters(normalizeText(description.value));
      var values = { count: String(length), min: String(DESCRIPTION_MIN), max: String(DESCRIPTION_MAX) };
      count.textContent = t(length < DESCRIPTION_MIN ? 'count_short_label' : 'count_label', values);
      count.classList.toggle('is-over', length > DESCRIPTION_MAX);
    }

    function retryAfterSeconds(answer) {
      var details = (answer.body && answer.body.details) || {};
      var seconds = Number(details.retry_after_seconds);
      if (!isFinite(seconds) || seconds <= 0) seconds = Number(answer.retryAfter);
      return isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
    }

    /** A refused `POST /jobs`: the form stays as it was, with the code's words and the way on. */
    function showRequestError(answer) {
      var code = answer.body && typeof answer.body.error === 'string' ? answer.body.error : null;
      var details = (answer.body && answer.body.details) || {};

      if (code === 'invalid_input') {
        var fields = details.fields || {};
        if (state.mode === 'new') {
          if (fields.name === 'required') return showFormError(t('name_missing'), '', nameInput);
          if (fields.name === 'too_long') return showFormError(t('name_too_long', { max: String(NAME_MAX) }), '', nameInput);
          if (fields.description === 'required') return showFormError(t('description_missing'), '', description);
          if (fields.description === 'too_short') return showFormError(t('description_too_short', { min: String(DESCRIPTION_MIN) }), '', description);
          if (fields.description === 'too_long') return showFormError(t('description_too_long', { max: String(DESCRIPTION_MAX) }), '', description);
          if (fields.ownership) return showFormError(t('ownership_missing'), '', ownership);
          if (fields.platforms) return showFormError(t('error_invalid_input'), '', platforms);
          return showFormError(t('error_invalid_input'), '', null);
        }
        if (fields.inputs === 'missing') return showFormError(t('missing_link'), '', links);
        var stores = ['google_play', 'app_store'];
        for (var i = 0; i < stores.length; i++) {
          if (fields[stores[i]] === 'unreadable') return showFormError(t('field_link_unreadable', { store: storeName(stores[i]) }), '', links);
          if (fields[stores[i]] === 'too_long') return showFormError(t('field_link_too_long', { store: storeName(stores[i]) }), '', links);
        }
        if (fields.ownership) return showFormError(t('ownership_missing'), '', ownership);
        return showFormError(t('error_invalid_input'), '', links);
      }

      if (code === 'rate_limited') {
        startCountdown(t('error_rate_limited'), retryAfterSeconds(answer));
        return;
      }

      // The images of the "not published yet" tab: the service names the field, the page names the image.
      if (code === 'logo_missing') return showFormError(t('error_logo_missing'), '', fileInputs.logo);
      if (code === 'too_many_files') return showFormError(t('error_too_many_files'), '', fileInputs[details.field] || fileInputs.screenshots);
      if (code === 'file_type' || code === 'file_too_large') {
        var image = t(details.field === 'logo' ? 'file_logo' : details.field === 'screenshots' ? 'file_screenshot' : 'file_any');
        var key = code === 'file_type' ? 'error_file_type' : details.reason === 'pixels' ? 'error_file_pixels' : details.reason === 'bytes' && details.field ? 'error_file_too_large' : 'error_files_total';
        return showFormError(t(key, { file: image }), '', fileInputs[details.field] || null);
      }

      // `not_found` on POST /jobs means the service answers no such path (a moved or switched-off tool); its own words
      // ("this result is no longer available") are for a poll of a job that has expired.
      if (code === 'not_found') code = 'unavailable';
      var message = code && typeof words['error_' + code] === 'string' && words['error_' + code] !== '' ? t('error_' + code) : t(answer.status >= 500 ? 'error_internal' : 'error_generic');
      var resets = localTime(details.resets_at);
      showFormError(message, resets ? t('resets_at', { time: resets }) : '', null);
    }

    function startCountdown(message, seconds) {
      stopCountdown();
      if (seconds <= 0) {
        showFormError(message, '', null);
        return;
      }
      state.blockedUntil = Date.now() + seconds * 1000;
      syncBuild();
      formError.textContent = message;
      function tick() {
        var left = Math.ceil((state.blockedUntil - Date.now()) / 1000);
        if (left <= 0) {
          stopCountdown();
          formMeta.textContent = '';
          return;
        }
        formMeta.textContent = t('retry_in', { seconds: String(left) });
      }
      tick();
      state.countdownTimer = window.setInterval(tick, 1000);
    }

    function stopCountdown() {
      if (state.countdownTimer) window.clearInterval(state.countdownTimer);
      state.countdownTimer = null;
      state.blockedUntil = 0;
      syncBuild();
    }

    /* ── The security check: one token per submit, a fresh one after every answer ── */

    function renderBot() {
      if (!window.turnstile || typeof window.turnstile.render !== 'function' || !siteKey) {
        wait.textContent = t('bot_unavailable');
        return;
      }
      try {
        state.botAction = actions[state.mode];
        state.botWidget = window.turnstile.render(botSlot, {
          sitekey: siteKey,
          action: state.botAction,
          size: 'flexible',
          theme: 'light',
          callback: function (token) {
            state.botToken = token;
            if (state.waitingForBot) send(state.waitingForBot);
          },
          'expired-callback': function () { state.botToken = null; },
          'timeout-callback': function () {
            state.botToken = null;
            if (state.waitingForBot) {
              state.waitingForBot = false;
              wait.textContent = '';
              setBusy(false);
            }
          },
          'error-callback': function () {
            state.botToken = null;
            if (state.waitingForBot) {
              state.waitingForBot = false;
              setBusy(false);
              wait.textContent = '';
              showFormError(t('bot_unavailable'), '', null);
            }
          },
        });
      } catch (error) {
        state.botWidget = null;
        wait.textContent = t('bot_unavailable');
      }
    }

    /**
     * The widget is rendered the first time the form is shown, and given a fresh challenge every later time; a token is
     * bound to its action (`tool-store-link`, `tool-app-details`), so another tab's form gets a widget of its own.
     */
    function ensureBot() {
      if (state.botWidget !== null && state.botAction !== actions[state.mode]) removeBot();
      if (state.botWidget === null) renderBot();
      else resetBot();
    }

    function removeBot() {
      state.botToken = null;
      if (state.botWidget !== null && window.turnstile) {
        try { window.turnstile.remove(state.botWidget); } catch (error) { /* already gone */ }
      }
      state.botWidget = null;
      state.botAction = null;
      botSlot.textContent = '';
    }

    function resetBot() {
      state.botToken = null;
      if (state.botWidget !== null && window.turnstile) {
        try { window.turnstile.reset(state.botWidget); } catch (error) { /* a reset of a widget the page already lost */ }
      }
    }

    /* ── Live progress ── */

    /** A start in flight (an upload, a wait for the security check) is dropped: its answer would no longer be shown. */
    function cancelStart() {
      if (state.upload) {
        var sending = state.upload;
        state.upload = null;
        sending.abort();
      }
      state.waitingForBot = false;
      state.submitAfterChecks = false;
      wait.textContent = '';
      hideUpload();
      if (state.busy) setBusy(false);
    }

    function follow(id, pollMs) {
      cancelStart();
      stopFollowing();
      state.jobId = id;
      state.failures = 0;
      state.retryNotBefore = 0;
      state.pollMs = pollInterval(pollMs);
      state.startedAt = Date.now();
      clearApp();
      renderSkeleton();
      reconnecting.hidden = true;
      show('progress');
      tickClock();
      state.clockTimer = window.setInterval(tickClock, 1000);
      poll();
    }

    function pollInterval(ms) {
      var value = Number(ms);
      return isFinite(value) && value > 0 ? Math.max(MIN_POLL_MS, value) : DEFAULT_POLL_MS;
    }

    function stopFollowing() {
      state.generation++;
      state.jobId = null;
      if (state.inFlight) state.inFlight.abort();
      state.inFlight = null;
      window.clearTimeout(state.pollTimer);
      window.clearInterval(state.clockTimer);
      state.pollTimer = null;
      state.clockTimer = null;
    }

    function tickClock() {
      elapsed.textContent = t('elapsed', { time: minutesAndSeconds(Date.now() - state.startedAt) });
    }

    function schedule(ms) {
      window.clearTimeout(state.pollTimer);
      state.pollTimer = window.setTimeout(poll, Math.max(MIN_POLL_MS, ms));
    }

    function poll() {
      window.clearTimeout(state.pollTimer);
      state.pollTimer = null;
      if (!state.jobId || state.inFlight || document.hidden) return;
      var generation = state.generation;
      var controller = new AbortController();
      state.inFlight = controller;

      fetch(apiBase + '/jobs/' + encodeURIComponent(state.jobId), {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      })
        .then(readJson)
        .then(function (answer) {
          if (generation !== state.generation) return;
          state.inFlight = null;
          onPoll(answer);
        })
        .catch(function () {
          if (generation !== state.generation) return;
          state.inFlight = null;
          onTrouble();
        });
    }

    function onPoll(answer) {
      if (answer.status === 200 && answer.body) {
        state.failures = 0;
        state.retryNotBefore = 0;
        reconnecting.hidden = true;
        var job = answer.body;
        state.pollMs = pollInterval(job.poll_after_ms);
        setApp(job.app);
        if (Array.isArray(job.steps)) renderSteps(job.steps);
        if (job.status === 'finished') return finished(job);
        if (job.status === 'failed') return failed(job.error);
        return schedule(state.pollMs);
      }
      if (answer.status === 429) {
        var delay = Math.max(state.pollMs, retryAfterSeconds(answer) * 1000);
        state.retryNotBefore = Date.now() + delay;
        return schedule(delay);
      }
      if (answer.status >= 400 && answer.status < 500) {
        stopFollowing();
        window.history.replaceState(window.history.state, '', addressWithoutHash());
        return showStop(t('expired_heading'), t('error_not_found'), '', false);
      }
      onTrouble();
    }

    /** A network error or a 5xx: the build runs on, so the page keeps asking, more slowly each time, and says so quietly. */
    function onTrouble() {
      state.failures++;
      reconnecting.hidden = false;
      schedule(Math.min(MAX_BACKOFF_MS, state.pollMs * Math.pow(2, state.failures - 1)));
    }

    function onVisibility() {
      if (state.screen !== 'progress' || !state.jobId) return;
      if (document.hidden) {
        window.clearTimeout(state.pollTimer);
        state.pollTimer = null;
      } else if (Date.now() < state.retryNotBefore) {
        schedule(state.retryNotBefore - Date.now());
      } else {
        poll();
      }
    }

    function renderSkeleton() {
      stepsList.textContent = '';
      for (var i = 0; i < SKELETON_ROWS[state.mode]; i++) {
        var row = document.createElement('li');
        row.className = 'tool-step tool-step--skeleton';
        row.setAttribute('aria-hidden', 'true');
        row.innerHTML = '<span class="tool-step__mark"></span><span class="tool-step__bar"></span>';
        row.lastChild.style.setProperty('--w', (45 + ((i * 37) % 35)) + '%');
        stepsList.appendChild(row);
      }
    }

    function stepLabel(id) {
      var key = 'step_' + id;
      return /^[a-z_]+$/.test(id) && typeof words[key] === 'string' && words[key] !== '' ? words[key] : t('step_other');
    }

    /** The checklist from the service's `steps`: rows are kept by step id, so only a changed row changes. */
    function renderSteps(steps) {
      stepsList.querySelectorAll('.tool-step--skeleton').forEach(function (row) { row.remove(); });
      var seen = {};
      steps.forEach(function (step, index) {
        var id = step && typeof step.id === 'string' ? step.id : 'step-' + index;
        var stepState = step && STEP_STATES.indexOf(step.state) !== -1 ? step.state : 'waiting';
        seen[id] = true;
        var row = Array.prototype.find.call(stepsList.children, function (child) { return child.dataset.step === id; });
        if (!row) {
          row = document.createElement('li');
          row.className = 'tool-step';
          row.dataset.step = id;
          row.setAttribute('aria-atomic', 'true');
          row.innerHTML = '<span class="tool-step__mark" aria-hidden="true"></span><span class="tool-step__label"></span><span class="visually-hidden"></span>';
          row.children[1].textContent = stepLabel(id);
        }
        if (stepsList.children[index] !== row) stepsList.insertBefore(row, stepsList.children[index] || null);
        if (row.dataset.state !== stepState) {
          row.dataset.state = stepState;
          STEP_STATES.forEach(function (name) { row.classList.toggle('is-' + name, name === stepState); });
          row.children[2].textContent = ', ' + t('state_' + stepState);
        }
      });
      Array.prototype.slice.call(stepsList.children).forEach(function (row) {
        if (!seen[row.dataset.step]) row.remove();
      });
      syncStepOrb();
    }

    /* ── The result ── */

    function finished(job) {
      stopFollowing();
      var result = job.result || {};
      if (result.state === 'claimed') return showStop(t('claimed_heading'), t('claimed_text'), '', false);
      if (result.state === 'expired') return showStop(t('expired_heading'), t('expired_text'), '', false);
      var preview = httpsUrl(result.preview_url);
      var claim = httpsUrl(result.claim_url);
      if (result.links_unavailable || !preview || !claim) {
        return showStop(t('stop_heading'), t('links_unavailable'), t('try_returned'), true);
      }
      frame.src = preview;
      open.href = preview;
      keeps.forEach(function (link) { link.href = claim; });
      showAddress(preview);
      showReady(result.notices);
      var left = timeLeft(result.expires_at);
      expires.textContent = left;
      expires.hidden = left === '';
      setView(state.view);
      show('result');
      if (resultLight) resultLight.flash(RESULT_LIGHT_MS);
    }

    /** The address the website really got, read from its preview: a chosen name that was taken by then became another. */
    function showAddress(preview) {
      var host = new URL(preview).hostname;
      var text = t('address_result', { address: host });
      var ours = host.slice(-(fullAddress('').length)) === fullAddress('');
      resultAddress.textContent = ours ? text : '';
      resultAddress.hidden = !ours || text === '';
    }

    /**
     * The "Already on your website" items that name a feature: shown for the features asked for with this build. The
     * choice is kept with the address in the browser's history, so a reload knows it; a link opened elsewhere does not,
     * and shows the items every website has. Reviews are listed only when the website quotes real ones.
     */
    function showReady(notices) {
      var saved = window.history.state && window.history.state.toolWanted;
      var asked = Array.isArray(saved) ? saved : [];
      var noReviews = Array.isArray(notices) && notices.some(function (notice) { return notice && NO_REVIEWS.indexOf(notice.code) !== -1; });
      readyItems.forEach(function (item) {
        var feature = item.getAttribute('data-tool-ready');
        item.hidden = asked.indexOf(feature) === -1 || (feature === 'testimonials' && noReviews);
      });
    }

    /** The history entry of a build: what was asked for beside what the entry already held. */
    function historyState(asked) {
      return Object.assign({}, window.history.state, { toolWanted: asked || [] });
    }

    /**
     * How long the preview is kept, from the service's `expires_at`: whole hours (rounded) from an hour up, minutes
     * under it, nothing when the time is absent, unreadable or already past.
     */
    function timeLeft(iso) {
      var ms = typeof iso === 'string' ? new Date(iso).getTime() - Date.now() : NaN;
      if (!isFinite(ms) || ms <= 0) return '';
      var minutes = Math.ceil(ms / 60000);
      if (minutes < 60) return minutes === 1 ? t('expires_minute') : t('expires_minutes', { count: String(minutes) });
      var hours = Math.round(ms / 3600000);
      return hours === 1 ? t('expires_hour') : t('expires_hours', { count: String(hours) });
    }

    function setView(view) {
      state.view = view === 'phone' ? 'phone' : 'desktop';
      frameWrap.setAttribute('data-view', state.view);
      root.querySelectorAll('[data-tool-view]').forEach(function (button) {
        button.setAttribute('aria-pressed', button.getAttribute('data-tool-view') === state.view ? 'true' : 'false');
      });
      fitFrame();
    }

    /** Desktop on a narrow screen is the site at 1280px, scaled down to fit, so it shows the desktop layout. */
    function fitFrame() {
      var width = frameWrap.clientWidth;
      var desktopWidth = 1280;
      if (state.view === 'desktop' && width > 0 && width < desktopWidth) {
        var scale = width / desktopWidth;
        frame.style.width = desktopWidth + 'px';
        frame.style.height = frameWrap.clientHeight / scale + 'px';
        frame.style.transform = 'scale(' + scale + ')';
      } else {
        frame.style.width = '';
        frame.style.height = '';
        frame.style.transform = '';
      }
    }

    /* ── Stops: a failed build, a gone, kept or ended result ── */

    function showStop(heading, text, meta, canRetry) {
      stopHeading.textContent = heading;
      stopText.textContent = text;
      stopMeta.textContent = meta || '';
      stopMeta.hidden = !meta;
      picks.hidden = true;
      picks.textContent = '';
      retry.hidden = !canRetry;
      show('stop');
    }

    function failed(error) {
      stopFollowing();
      var code = error && typeof error.code === 'string' ? error.code : '';
      var details = (error && error.details) || {};
      var key = SHARED_FAILURES[code] || 'fail_' + code;
      var message = typeof words[key] === 'string' && words[key] !== '' ? t(key) : t('error_generic');
      var notes = [];
      var resets = localTime(details.resets_at);
      if (resets) notes.push(t('resets_at', { time: resets }));
      if (error && error.try_returned === true) notes.push(t('try_returned'));

      showStop(t('stop_heading'), message, notes.join(' '), code !== 'refused');
      if (code === 'different_apps' && Array.isArray(details.apps)) showPicks(details.apps);
    }

    /** `different_apps`: each app the two links lead to, and a way to build with one of them. */
    function showPicks(apps) {
      apps.slice(0, 2).forEach(function (app) {
        var url = app && httpsUrl(app.url);
        if (!url || typeof app.name !== 'string') return;
        var item = document.createElement('li');
        item.className = 'tool-pick';
        var icon = httpsUrl(app.icon);
        if (icon) {
          var image = document.createElement('img');
          image.className = 'tool-pick__icon';
          image.alt = '';
          image.width = 52;
          image.height = 52;
          image.referrerPolicy = 'no-referrer';
          image.onerror = function () { image.remove(); };
          image.src = icon;
          item.appendChild(image);
        }
        var text = document.createElement('span');
        text.className = 'tool-pick__text';
        var name = document.createElement('span');
        name.className = 'tool-pick__name';
        name.textContent = app.name;
        var meta = document.createElement('span');
        meta.className = 'tool-pick__meta';
        meta.textContent = [typeof app.developer === 'string' ? app.developer : '', app.store === 'google_play' || app.store === 'app_store' ? storeName(app.store) : '']
          .filter(Boolean).join(' · ');
        text.appendChild(name);
        text.appendChild(meta);
        item.appendChild(text);
        var choose = document.createElement('button');
        choose.type = 'button';
        choose.className = 'btn btn--primary';
        choose.textContent = t('pick_label');
        choose.setAttribute('aria-label', t('pick_label') + ': ' + app.name);
        choose.addEventListener('click', function () {
          links.value = url;
          backToForm();
        });
        item.appendChild(choose);
        picks.appendChild(item);
      });
      picks.hidden = picks.children.length === 0;
      if (!picks.hidden) retry.hidden = true;
    }

    /* ── Ways on ── */

    function leaveResult() {
      stopFollowing();
      frame.removeAttribute('src');
      keeps.forEach(function (link) { link.removeAttribute('href'); });
      open.removeAttribute('href');
      window.history.replaceState(window.history.state, '', addressWithoutHash());
    }

    /** Try again: the form as the visitor left it, a fresh security check, and a new `client_key` on Build. */
    function backToForm() {
      leaveResult();
      clearFormError();
      setBusy(false);
      state.clientKey = null;
      forgetAddresses();
      settleAddress();
      show('start', build);
    }

    function startOver() {
      leaveResult();
      form.reset();
      onAddressInput();
      clearFiles();
      updateCount();
      clearFormError();
      setBusy(false);
      state.clientKey = null;
      show('start', firstField());
    }

    function onHashChange() {
      var id = jobIdFromHash();
      if (id && JOB_ID.test(id)) {
        if (id !== state.jobId) follow(id);
      } else if (state.screen !== 'start') {
        startOver();
      }
    }

    /* ── Wiring ── */

    function onClick(event) {
      var target = event.target.closest('[data-tool-restart], [data-tool-retry], [data-tool-view], [data-tool-tab], [data-tool-remove]');
      if (!target || !root.contains(target)) return;
      if (target.hasAttribute('data-tool-view')) setView(target.getAttribute('data-tool-view'));
      else if (target.hasAttribute('data-tool-tab')) selectTab(target.getAttribute('data-tool-tab'), false);
      else if (target.hasAttribute('data-tool-remove')) removeFile(target.getAttribute('data-tool-remove'), Number(target.getAttribute('data-index')));
      else if (target.hasAttribute('data-tool-retry')) backToForm();
      else startOver();
    }

    /** Editing the form clears a message about it; a countdown stays until it has run out. */
    function onInput(event) {
      if (event.target === description) updateCount();
      if (event.target === addressInput) {
        if (event.isComposing) onAddressComposing();
        else onAddressInput();
      }
      if (event.target.hasAttribute('data-tool-file')) return;
      if (formError.textContent !== '' && Date.now() >= state.blockedUntil) showFormError('', '', null);
    }

    var dragEvents = ['dragenter', 'dragover', 'dragleave', 'drop'];
    form.addEventListener('submit', onSubmit);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onFileChangeIfFile);
    addressInput.addEventListener('compositionend', onAddressInput);
    addressInput.addEventListener('change', settleAddress);
    tabList.addEventListener('keydown', onTabKey);
    root.addEventListener('click', onClick);
    dragEvents.forEach(function (name) { document.addEventListener(name, onDrag); });
    document.addEventListener('dragend', onDragEnd);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('hashchange', onHashChange);
    var resize = typeof ResizeObserver === 'function' ? new ResizeObserver(fitFrame) : null;
    if (resize) resize.observe(frameWrap);

    function onFileChangeIfFile(event) {
      if (event.target.hasAttribute('data-tool-file')) onFileChange(event);
    }

    if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches) state.view = 'phone';
    setMode(modeFromAddress(), false);
    updateCount();
    // The browser may put back what was typed before a reload.
    if (addressInput.value !== '') onAddressInput();
    var initial = jobIdFromHash();
    if (initial !== null && JOB_ID.test(initial)) {
      follow(initial);
    } else {
      if (initial !== null) window.history.replaceState(window.history.state, '', addressWithoutHash());
      ensureBot();
    }
    syncStartLight();

    return function cleanup() {
      [startLight, resultLight].forEach(function (light) { if (light) light.destroy(); });
      [buildOrb, stepOrb].forEach(function (effect) { if (effect) effect.orb.destroy(); });
      stopFollowing();
      stopCountdown();
      cancelStart();
      clearFiles();
      form.removeEventListener('submit', onSubmit);
      form.removeEventListener('input', onInput);
      form.removeEventListener('change', onFileChangeIfFile);
      addressInput.removeEventListener('compositionend', onAddressInput);
      addressInput.removeEventListener('change', settleAddress);
      stopAddressCheck();
      tabList.removeEventListener('keydown', onTabKey);
      dragEvents.forEach(function (name) { document.removeEventListener(name, onDrag); });
      document.removeEventListener('dragend', onDragEnd);
      root.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('hashchange', onHashChange);
      if (resize) resize.disconnect();
      if (state.botWidget !== null && window.turnstile) {
        try { window.turnstile.remove(state.botWidget); } catch (error) { /* already gone with the section */ }
      }
    };
  }

  /* Once per section root: at parse, and again when the theme editor re-renders the section. */
  var active = new WeakMap();

  function mount(scope) {
    var roots = scope.matches && scope.matches(ROOT) ? [scope] : Array.prototype.slice.call(scope.querySelectorAll(ROOT));
    roots.forEach(function (root) {
      if (!active.has(root)) active.set(root, setup(root));
    });
  }

  function unmount(scope) {
    var roots = scope.matches && scope.matches(ROOT) ? [scope] : Array.prototype.slice.call(scope.querySelectorAll(ROOT));
    roots.forEach(function (root) {
      var cleanup = active.get(root);
      active.delete(root);
      if (cleanup) cleanup();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(document); });
  else mount(document);

  document.addEventListener('shopify:section:load', function (event) { mount(event.target); });
  document.addEventListener('shopify:section:unload', function (event) { unmount(event.target); });
})();
