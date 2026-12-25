import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import './core.js';
const C = globalThis.HoverCore;

test('uses automatic detection for reading and swaps languages in reverse', () => {
  assert.deepEqual(C.direction(), { from: 'auto', to: 'en' });
  assert.deepEqual(C.direction({ home: 'ga', learn: 'de', reverse: true }), { from: 'ga', to: 'de' });
  assert.deepEqual(C.settings({ home: 'unsafe', mode: 'unsafe', reverse: 'true' }), C.defaults);
});
test('encodes the requested text without changing the destination or adding page data', () => {
  const url = C.providerURL('  Grüß dich & #hallo? 🐟  ', { from: 'auto', to: 'en' });
  assert.equal(url.origin, 'https://translate.googleapis.com');
  assert.equal(url.searchParams.get('q'), 'Grüß dich & #hallo? 🐟');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['client', 'dt', 'q', 'sl', 'tl']);
  assert.throws(() => C.providerURL('hello', { from: 'en', to: 'en' }), /different languages/);
  assert.throws(() => C.providerURL('hello', { from: 'auto', to: '*' }), /supported language/);
});
test('rejects blank and oversized text and repairs malformed UTF-16', () => {
  assert.throws(() => C.checkedText('  '), /some text/);
  assert.throws(() => C.checkedText('a'.repeat(501)), /shorter/);
  assert.throws(() => C.checkedText('🐟'.repeat(501)), /shorter/);
  assert.equal(C.checkedText('x\ud83d'), 'x�');
});
test('combines all segments and rejects a malformed provider result', () => {
  assert.deepEqual(C.providerResult([[['Hi. '], ['How are you?']], null, 'de'], 'en'), {
    text: 'Hi. How are you?', language: 'en', detected: 'de'
  });
  assert.throws(() => C.providerResult([[]], 'en'), /no result/);
});
test('finds accented and CJK words without selecting surrounding punctuation', () => {
  assert.deepEqual(C.wordSpan('¡Buenos días!', 10), { text: 'días', start: 8, end: 12 });
  assert.ok(C.wordSpan('日本語の翻訳', 1)?.text);
  assert.equal(C.wordSpan('  ,  ', 2), null);
});
test('limits page access to exact HTTP(S) scheme and hostname', () => {
  const pattern = C.sitePattern('https://name:secret@example.com:8443/a?private#secret');
  assert.equal(pattern, 'https://example.com/*');
  assert.equal(C.sitePattern('http://sub.example.com/'), 'http://sub.example.com/*');
  assert.equal(C.sitePattern('chrome://extensions/'), null);
  assert.equal(C.sitePattern('file:///private'), null);
  assert.notEqual(C.scriptId(pattern), C.scriptId('http://example.com/*'));
});
test('manifest is loadable in place and requires no access to browsing sites by default', () => {
  const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url)));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.host_permissions, ['https://translate.googleapis.com/*']);
  assert.ok(!manifest.content_scripts);
  assert.ok(!manifest.externally_connectable);
  for (const file of [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons)]) {
    assert.ok(existsSync(new URL(file, import.meta.url)), file);
  }
});
