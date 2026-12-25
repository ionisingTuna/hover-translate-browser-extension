'use strict';
const C = globalThis.HoverCore;
const $ = id => document.getElementById(id);
const fields = ['home', 'learn', 'mode', 'reverse'];
let tab, pattern, pageEnabled = false, result, sequence = 0, storageReady = Promise.resolve();
const status = $('status');
const siteStatus = $('site-status');
const input = $('input');
const submit = $('submit');
const site = $('site');
$('version').textContent = `v${chrome.runtime.getManifest().version}`;
for (const field of ['home', 'learn']) {
  for (const [code, label] of C.languages) $(field).add(new Option(label, code));
}
function readFields() {
  return C.settings({ home: $('home').value, learn: $('learn').value, mode: $('mode').value, reverse: $('reverse').checked });
}
function directionLabel() {
  const { from, to } = C.direction(readFields());
  const label = code => C.languages.find(([value]) => value === code)?.[1] ?? 'Auto-detect';
  $('direction').textContent = `${label(from)} → ${label(to)}`;
}
function resetResult() {
  sequence++;
  submit.disabled = false;
  result = null;
  $('output').textContent = '';
  $('result').hidden = true;
  status.textContent = '';
}
async function message(data) {
  const response = await chrome.runtime.sendMessage(data);
  if (!response?.ok) throw new Error(response?.error ?? 'The extension did not respond. Try again.');
  return response.result;
}
function updateSiteButton() {
  site.disabled = !pattern;
  site.textContent = pageEnabled ? 'Disable' : 'Enable';
}

(async () => {
  try {
    const prefs = C.settings((await chrome.storage.local.get('prefs')).prefs);
    for (const field of fields) {
      if (field === 'reverse') $(field).checked = prefs.reverse;
      else $(field).value = prefs[field];
      $(field).addEventListener('change', () => {
        const next = readFields();
        storageReady = storageReady.catch(() => {}).then(() => chrome.storage.local.set({ prefs: next }));
        resetResult();
        directionLabel();
        storageReady.catch(() => { status.textContent = 'Could not save settings.'; });
      });
    }
    directionLabel();
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pattern = C.sitePattern(tab?.url);
    $('site-name').textContent = pattern ? new URL(tab.url).hostname : 'Not available on this tab';
    if (pattern) {
      const key = C.siteKey(pattern);
      pageEnabled = Boolean((await chrome.storage.local.get(key))[key] && await chrome.permissions.contains({ origins: [pattern] }));
    }
    updateSiteButton();
  } catch { siteStatus.textContent = 'Could not load page access. Try reopening the popup.'; }
})();

site.addEventListener('click', async () => {
  if (!pattern) return;
  site.disabled = true;
  siteStatus.textContent = '';
  const enable = !pageEnabled;
  try {
    await message({ type: 'page-access', tabId: tab.id, pattern, enabled: enable });
    pageEnabled = enable;
    siteStatus.textContent = enable ? 'Page translation is on for this site.' : 'Page translation is off for this site.';
  } catch (error) { siteStatus.textContent = error.message; }
  finally { updateSiteButton(); }
});

$('translate').addEventListener('submit', async event => {
  event.preventDefault();
  resetResult();
  const id = sequence;
  submit.disabled = true;
  status.textContent = 'Translating…';
  try {
    await storageReady;
    const reply = await message({ type: 'translate', text: input.value });
    if (id !== sequence) return;
    result = reply;
    $('output').textContent = result.text;
    $('output').lang = result.language;
    $('result').hidden = false;
    status.textContent = '';
  } catch (error) { if (id === sequence) status.textContent = error.message; }
  finally { if (id === sequence) submit.disabled = false; }
});
input.addEventListener('input', resetResult);
$('copy').addEventListener('click', async () => {
  if (!result) return;
  try { await C.copy(result.text); status.textContent = 'Copied.'; }
  catch (error) { status.textContent = error.message; }
});
$('speak').addEventListener('click', () => {
  if (!result) return;
  try { C.speak(result); status.textContent = 'Playing translation.'; }
  catch (error) { status.textContent = error.message; }
});
globalThis.speechSynthesis?.getVoices();
