'use strict';
importScripts('core.js');
const C = globalThis.HoverCore;
/** @typedef {ReturnType<typeof C.providerResult>} Translation */
/** @type {Map<string, Translation>} */
const cache = new Map();
/** @type {Map<string, Promise<Translation>>} */
const pending = new Map();
let cooldown = 0;
const requiredHost = 'https://translate.googleapis.com/*';

/** @param {URL} query @param {string} to */
async function fetchTranslation(query, to) {
  if (Date.now() < cooldown) throw new Error('The translation service is busy. Try again in a minute.');
  let response;
  try {
    response = await fetch(query, {
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });
  } catch { throw new Error('Could not reach the translation service. Try again.'); }
  if (response.status === 429) {
    cooldown = Date.now() + 60_000;
    throw new Error('The translation service is busy. Try again in a minute.');
  }
  if (!response.ok) throw new Error('The translation service is unavailable. Try again later.');
  const result = C.providerResult(await response.json().catch(() => null), to);
  cache.set(query.href, result);
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return result;
}

/** @param {unknown} text @param {chrome.runtime.MessageSender} sender */
async function translate(text, sender) {
  const raw = await chrome.storage.local.get('prefs');
  const direction = C.direction(raw.prefs);
  if (sender.url !== chrome.runtime.getURL('popup.html')) {
    const pattern = C.sitePattern(sender.url);
    if (!sender.tab || sender.frameId !== 0 || !pattern) throw new Error('This page is not supported.');
    const key = C.siteKey(pattern);
    if (!(await chrome.storage.local.get(key))[key] || !(await chrome.permissions.contains({ origins: [pattern] }))) {
      throw new Error('Enable page translation for this site in the toolbar first.');
    }
  }
  const query = C.providerURL(text, direction);
  if (cache.has(query.href)) return cache.get(query.href);
  if (pending.has(query.href)) return pending.get(query.href);
  if (pending.size >= 6) throw new Error('Too many requests. Try again in a moment.');
  const job = fetchTranslation(query, direction.to).finally(() => pending.delete(query.href));
  pending.set(query.href, job);
  return job;
}

/** @param {number} tabId @param {string} pattern @param {boolean} enabled */
async function setPageAccess(tabId, pattern, enabled) {
  const tab = await chrome.tabs.get(tabId);
  if (!pattern || C.sitePattern(tab.url) !== pattern) throw new Error('The tab changed. Reopen the popup and try again.');
  const id = C.scriptId(pattern);
  const key = C.siteKey(pattern);
  if (!enabled) {
    await chrome.storage.local.remove(key);
    const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    if (registered) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    if (pattern !== requiredHost) await chrome.permissions.remove({ origins: [pattern] });
    return;
  }
  if (!(await chrome.permissions.contains({ origins: [pattern] }))) throw new Error('Site access was not granted.');
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (!registered) await chrome.scripting.registerContentScripts([{
    id, matches: [pattern], js: ['core.js', 'content.js'], runAt: 'document_idle', allFrames: false
  }]);
  await chrome.storage.local.set({ [key]: true });
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['core.js', 'content.js'] });
  } catch {
    await chrome.storage.local.remove(key);
    await chrome.scripting.unregisterContentScripts({ ids: [id] });
    if (pattern !== requiredHost) await chrome.permissions.remove({ origins: [pattern] });
    throw new Error('Chrome does not allow extensions on this page. Try a normal website.');
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !message) return;
  let job;
  if (message.type === 'translate') job = translate(message.text, sender);
  if (message.type === 'page-access' && sender.url === chrome.runtime.getURL('popup.html')) {
    const { tabId, pattern, enabled } = message;
    if (!Number.isInteger(tabId) || pattern !== C.sitePattern(pattern)) return;
    // Ask synchronously while the toolbar click's user gesture is still active.
    // The worker completes registration even if Chrome closes the toolbar popup.
    job = enabled === true
      ? chrome.permissions.request({ origins: [pattern] }).then(granted => {
        if (!granted) throw new Error('Page translation stays off.');
        return setPageAccess(tabId, pattern, true);
      })
      : setPageAccess(tabId, pattern, false);
  }
  if (!job) return;
  job.then(result => sendResponse({ ok: true, result }), error => sendResponse({ ok: false, error: error.message }));
  return true;
});
