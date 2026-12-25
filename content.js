(() => {
  'use strict';
  if (globalThis.hoverTranslateInstalled || !globalThis.HoverCore) return;
  const C = globalThis.HoverCore;
  const pattern = C.sitePattern(location.href);
  if (!pattern) return;
  globalThis.hoverTranslateInstalled = true;
  const key = C.siteKey(pattern);
  const excluded = 'input,textarea,select,button,[role="textbox"],[role="combobox"],[role="button"],iframe';
  let prefs = C.defaults;
  let enabled = false;
  let generation = 0;
  /** @typedef {{text:string, node:Node | null, start:number, x:number, y:number, selected?:boolean}} Candidate */
  /** @type {number} */ let timer, dismissTimer;
  /** @type {Candidate | null} */ let current, anchor;
  /** @type {ReturnType<typeof C.providerResult> | null} */ let result;
  /** @type {HTMLElement} */ let host, card, output, notice, actions;
  let pinned = false;
  let hoverPending = false;
  /** @type {Candidate | null} */
  let pressedSelection;

  /** @param {Record<string, unknown>} values */
  function update(values) {
    prefs = C.settings(/** @type {Record<string, unknown> | undefined} */ (values.prefs));
    enabled = values[key] === true;
    hide();
  }
  chrome.storage.local.get(['prefs', key]).then(update).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ('prefs' in changes || key in changes)) {
      update({ prefs: changes.prefs ? changes.prefs.newValue : prefs, [key]: changes[key] ? changes[key].newValue : enabled });
    }
  });

  /** @param {DOMRect} rect @param {number} x @param {number} y */
  const within = (rect, x, y, padding = 0) => rect.width > 0 && rect.height > 0 &&
    x >= rect.left - padding && x <= rect.right + padding && y >= rect.top - padding && y <= rect.bottom + padding;
  /** @param {MouseEvent} event @param {boolean} click @returns {Candidate | null} */
  function candidate(event, click) {
    const { clientX: x, clientY: y } = event;
    const target = event.target;
    if (!(target instanceof Element) || (target instanceof HTMLElement && target.isContentEditable) || target.closest(excluded) ||
      (click && target.closest('a[href],[role="link"],summary,label'))) return null;
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed) {
      const rect = Array.from({ length: selection.rangeCount }, (_, i) => [...selection.getRangeAt(i).getClientRects()])
        .flat().find(rect => within(rect, x, y, 2));
      if (rect && selection.toString().trim()) {
        const text = selection.toString().trim();
        return { text: text.slice(0, C.maxText + 1), node: selection.anchorNode, start: selection.anchorOffset, x, y: rect.bottom, selected: true };
      }
    }
    const caret = document.caretPositionFromPoint?.(x, y) ?? document.caretRangeFromPoint?.(x, y);
    if (!caret) return null;
    const node = 'offsetNode' in caret ? caret.offsetNode : caret.startContainer;
    const parent = node.parentElement;
    if (!(node instanceof Text) || (parent instanceof HTMLElement && parent.isContentEditable) || parent?.closest(excluded)) return null;
    const word = C.wordSpan(node.data, 'offset' in caret ? caret.offset : caret.startOffset);
    if (!word) return null;
    const range = document.createRange();
    range.setStart(node, word.start);
    range.setEnd(node, word.end);
    const rect = [...range.getClientRects()].find(rect => within(rect, x, y, 1));
    if (!rect) return null;
    return { text: word.text.slice(0, C.maxText + 1), node, start: word.start, x, y: rect.bottom };
  }

  function build() {
    host = document.createElement('hover-translate-card');
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host { all:initial !important; position:fixed !important; z-index:2147483647 !important; inset:0 !important; pointer-events:none !important; }
      #card { position:fixed; box-sizing:border-box; width:max-content; min-width:180px;
        max-width:min(340px,calc(100vw - 20px)); max-height:calc(100vh - 20px); overflow:auto; pointer-events:auto;
        padding:12px 14px; background:#111e28; color:#f5fbff; border:1px solid #335764; border-radius:13px;
        box-shadow:0 10px 30px #0005; font:14px/1.45 system-ui,sans-serif; }
      p { margin:0; } .name { color:#8ce2d4; text-transform:uppercase; font:700 10px/1.4 system-ui,sans-serif; letter-spacing:.12em; }
      #output { margin-top:5px; overflow-wrap:anywhere; white-space:pre-wrap; }
      #notice { font-size:12px; color:#bacbd3; } #notice:not(:empty) { margin-top:5px; }
      #actions { display:flex; flex-wrap:wrap; gap:6px; margin-top:9px; }
      #actions[hidden] { display:none; }
      button { appearance:none; font:600 11px/1.2 system-ui,sans-serif; cursor:pointer; color:#edfaff;
        background:#213644; border:1px solid #4a6671; border-radius:6px; padding:5px 8px; }
      button:hover { background:#344f60; } button:focus-visible { outline:2px solid #8ce2d4; outline-offset:2px; }
    `);
    root.adoptedStyleSheets = [sheet];
    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} name @param {string} [text] */
    const el = (tag, name, text) => {
      const node = document.createElement(tag);
      if (name) node.id = name;
      if (text) node.textContent = text;
      return node;
    };
    card = el('section', 'card');
    card.setAttribute('aria-label', 'Hover Translate');
    const title = el('p', '', 'Hover Translate');
    title.className = 'name';
    output = el('p', 'output');
    output.dir = 'auto';
    output.setAttribute('aria-live', 'polite');
    notice = el('p', 'notice');
    notice.setAttribute('role', 'status');
    actions = el('div', 'actions');
    /** @param {string} label @param {() => (void | Promise<void>)} handler */
    function button(label, handler) {
      const button = el('button', '', label);
      button.type = 'button';
      button.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse') event.preventDefault(); });
      button.addEventListener('click', event => {
        if (!event.isTrusted) return;
        Promise.resolve().then(handler).catch(error => { notice.textContent = error.message; });
      });
      return button;
    }
    actions.append(button('Copy', async () => { if (result) { await C.copy(result.text); notice.textContent = 'Copied.'; } }),
      button('Speak', () => { if (result) C.speak(result); }), button('Close', hide));
    card.append(title, output, notice, actions);
    root.append(card);
    card.addEventListener('pointerenter', () => clearTimeout(dismissTimer));
    card.addEventListener('pointerleave', () => { if (prefs.mode === 'hover') dismissSoon(); });
    card.addEventListener('focusin', () => { pinned = true; clearTimeout(dismissTimer); });
  }

  function position() {
    if (!anchor || !host?.isConnected) return;
    const { width, height } = card.getBoundingClientRect();
    const left = Math.max(10, Math.min(anchor.x - 14, window.innerWidth - width - 10));
    const below = anchor.y + 5;
    const top = below + height + 10 <= window.innerHeight ? below : Math.max(10, anchor.y - height - 20);
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }
  function hide() {
    clearTimeout(timer);
    clearTimeout(dismissTimer);
    generation++;
    current = anchor = null;
    result = null;
    pinned = hoverPending = false;
    host?.remove();
  }
  function dismissSoon() {
    if (pinned || !host?.isConnected) return;
    clearTimeout(dismissTimer);
    dismissTimer = setTimeout(hide, 280);
  }
  /** @param {Candidate} next @param {number} id */
  async function show(next, id) {
    if (!enabled || id !== generation) return;
    if (!host) build();
    anchor = next;
    result = null;
    output.removeAttribute('lang');
    output.textContent = 'Translating…';
    notice.textContent = '';
    actions.hidden = true;
    if (!host.isConnected) document.documentElement.append(host);
    position();
    try {
      const response = await chrome.runtime.sendMessage({ type: 'translate', text: next.text });
      if (!response?.ok) throw new Error(response?.error ?? 'No translation received.');
      if (id !== generation) return;
      result = response.result;
      output.textContent = result.text;
      output.lang = result.language;
      actions.hidden = false;
    } catch (error) {
      if (id !== generation) return;
      output.removeAttribute('lang');
      output.textContent = error.message;
    }
    position();
  }
  /** @param {Candidate | null} next @param {boolean} click */
  function schedule(next, click) {
    if (!next) {
      if (click) hide();
      else if (!host?.isConnected) hide();
      else {
        if (hoverPending) { clearTimeout(timer); hoverPending = false; current = null; }
        dismissSoon();
      }
      return;
    }
    clearTimeout(dismissTimer);
    if (current && next.text === current.text && next.node === current.node && next.start === current.start) return;
    clearTimeout(timer);
    current = next;
    const id = ++generation;
    if (click) void show(next, id);
    else {
      hoverPending = true;
      timer = setTimeout(() => { hoverPending = false; void show(next, id); }, 480);
    }
  }
  document.addEventListener('pointermove', event => {
    if (!enabled || prefs.mode !== 'hover' || !event.isTrusted || event.buttons || pinned ||
      event.target === host || event.pointerType !== 'mouse') return;
    schedule(candidate(event, false), false);
  }, { passive: true });
  document.addEventListener('pointerdown', event => {
    pressedSelection = null;
    if (enabled && prefs.mode === 'click' && event.isTrusted && event.button === 0 && event.target !== host &&
      !document.getSelection()?.isCollapsed) {
      const next = candidate(event, true);
      if (next?.selected) pressedSelection = next;
    }
  }, { capture: true, passive: true });
  document.addEventListener('click', event => {
    if (!enabled || prefs.mode !== 'click' || !event.isTrusted || !event.detail || event.target === host ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    const next = candidate(event, true);
    schedule(next?.selected ? next : pressedSelection ?? next, true);
    pressedSelection = null;
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  document.documentElement.addEventListener('pointerleave', dismissSoon, { passive: true });
  window.addEventListener('scroll', event => { if (event.target !== host) hide(); }, { passive: true, capture: true });
  window.addEventListener('resize', position, { passive: true });
  // Load the available voices before the first Speak click on browsers that populate the list lazily.
  globalThis.speechSynthesis?.getVoices();
})();
