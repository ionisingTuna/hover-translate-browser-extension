(() => {
  'use strict';
  /** @typedef {{home: string, learn: string, reverse: boolean, mode: 'click'|'hover'}} Settings */
  /** @typedef {{from: string, to: string}} Direction */
  /** @typedef {{text: string, language: string, detected: string|null}} Translation */
  /** @type {Readonly<Settings>} */
  const defaults = Object.freeze({ home: 'en', learn: 'de', reverse: false, mode: 'click' });
  const codes = 'af sq am ar hy as az eu be bn bs bg ca ceb zh-CN zh-TW co hr cs da nl en eo et fi fr fy gl ka de el gu ht ha haw he hi hmn hu is ig id ga it ja jv kn kk km rw ko ku ky lo la lv lt lb mk mg ms ml mt mi mr mn my ne no ny or ps fa pl pt pa ro ru sm gd sr st sn sd si sk sl so es su sw sv tl tg ta tt te th tr tk uk ur ug uz vi cy xh yi yo zu'.split(' ');
  const codeSet = new Set(codes);
  const display = new Intl.DisplayNames(['en-GB'], { type: 'language' });
  /** @param {string} code */
  const label = code => ({ 'zh-CN': 'Chinese (Simplified)', 'zh-TW': 'Chinese (Traditional)' })[code] ?? display.of(code);
  const languages = Object.freeze(codes.map(code => Object.freeze([code, label(code)]))
    .sort((a, b) => a[1].localeCompare(b[1], 'en-GB')));
  const maxText = 500;
  /** @param {Record<string, unknown>} [raw] @returns {Settings} */
  function settings(raw = {}) {
    return {
      home: typeof raw.home === 'string' && codeSet.has(raw.home) ? raw.home : defaults.home,
      learn: typeof raw.learn === 'string' && codeSet.has(raw.learn) ? raw.learn : defaults.learn,
      reverse: raw.reverse === true,
      mode: raw.mode === 'hover' ? 'hover' : 'click'
    };
  }
  /** @param {Record<string, unknown>} raw @returns {Direction} */
  function direction(raw) {
    const { home, learn, reverse } = settings(raw);
    return reverse ? { from: home, to: learn } : { from: 'auto', to: home };
  }
  /** @param {unknown} input */
  function checkedText(input) {
    if (typeof input !== 'string' || !input.trim()) throw new Error('Choose some text first.');
    const text = input.trim().toWellFormed();
    if (text.length > maxText || encodeURIComponent(text).length > 5000) {
      throw new Error('Choose a shorter passage (up to 500 characters).');
    }
    return text;
  }
  /** @param {unknown} text @param {Direction} languages */
  function providerURL(text, { from, to }) {
    if (!(from === 'auto' || codeSet.has(from)) || !codeSet.has(to)) throw new Error('Choose a supported language.');
    if (from === to) throw new Error('Choose two different languages for reverse translation.');
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.search = new URLSearchParams({ client: 'gtx', sl: from, tl: to, dt: 't', q: checkedText(text) }).toString();
    return url;
  }
  /** @param {unknown} payload @param {string} to @returns {Translation} */
  function providerResult(payload, to) {
    if (!Array.isArray(payload)) throw new Error('The translation service returned no result.');
    const parts = payload[0];
    const text = Array.isArray(parts) ? parts.map(part => Array.isArray(part) && typeof part[0] === 'string' ? part[0] : '').join('') : '';
    if (!text.trim()) throw new Error('The translation service returned no result.');
    return { text, language: to, detected: typeof payload?.[2] === 'string' ? payload[2] : null };
  }
  /** @param {string} [rawUrl] */
  function sitePattern(rawUrl) {
    try {
      const url = new URL(rawUrl);
      return /^https?:$/.test(url.protocol) ? `${url.protocol}//${url.hostname}/*` : null;
    } catch { return null; }
  }
  /** @param {string} pattern */
  const siteKey = pattern => `page:${pattern}`;
  /** @param {string} pattern */
  const scriptId = pattern => `site-${Array.from(new TextEncoder().encode(pattern), n => n.toString(16).padStart(2, '0')).join('')}`;
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  /** @param {string} text @param {number} offset */
  function wordSpan(text, offset) {
    if (offset < 0 || offset > text.length) return null;
    const parts = segmenter.segment(text);
    for (const i of [offset, offset - 1]) {
      const part = parts.containing(i);
      if (part?.isWordLike) return { text: part.segment, start: part.index, end: part.index + part.segment.length };
    }
    return null;
  }
  /** @param {string} text */
  async function copy(text) {
    try {
      if (navigator.clipboard) { await navigator.clipboard.writeText(text); return; }
    } catch { /* Try the legacy clipboard command while the button is active. */ }
    const field = document.createElement('textarea');
    const focused = document.activeElement;
    const selection = document.getSelection();
    const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
    field.value = text;
    field.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(field);
    try { field.select(); if (!document.execCommand('copy')) throw new Error('Clipboard access is unavailable.'); }
    finally {
      field.remove();
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
      if (ranges.length) { selection.removeAllRanges(); for (const range of ranges) selection.addRange(range); }
    }
  }
  /** @param {Pick<Translation, 'text' | 'language'>} translation */
  function speak({ text, language }) {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) throw new Error('Speech is unavailable in this browser.');
    const voices = speechSynthesis.getVoices().filter(voice => voice.localService);
    const lang = language.toLowerCase();
    const voice = voices.find(voice => voice.lang.toLowerCase() === lang) ||
      (!lang.includes('-') ? voices.find(voice => voice.lang.split('-')[0].toLowerCase() === lang) : null);
    if (!voice) throw new Error('No installed voice for this language.');
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    speechSynthesis.speak(utterance);
  }
  globalThis.HoverCore = Object.freeze({ defaults, languages, maxText, settings, direction, checkedText, providerURL,
    providerResult, sitePattern, siteKey, scriptId, wordSpan, copy, speak });
})();
