# Hover Translate

Hover Translate is a dependency-free Chrome extension that translates a word or selection in place. Its toolbar popup also translates text you type or paste. It is an independent implementation inspired by TransOver, with no copied extension code.

## Preview

<img src="screenshot-on-page.png" alt="In-page translation card beside German text, with Copy, Speak and Close controls" width="700">

<img src="screenshot-popup.png" alt="Toolbar popup translating Guten Morgen into Good morning" width="375">

[Watch the short promo video](promo.mp4).

## Install in Chrome

1. Download or clone this repository and extract it if needed.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Select **Load unpacked**, then choose the folder containing `manifest.json`. No build is needed.
4. For on-page translation, open a normal website, click the Hover Translate toolbar icon and choose **Enable** under **On this site**. You can turn it off again from the same spot.

## Use it

- **Click:** Click a word or select a phrase and click inside the selection. Links and form controls keep their normal behaviour.
- **Hover:** Change **Page trigger** to **Hover**, then pause over a word or over selected text. Move into the result card to keep it visible while you use its buttons.
- **Type:** Open the toolbar popup, enter text and choose **Translate**. This does not require access to the current web page.
- **Reverse:** Set **My language** and **Learning language**, then switch on **Reverse translation** to translate from your language into the one you are learning. In normal mode the source language is detected automatically.
- **Copy** and **Speak** work in both the on-page card and the popup. Speech uses a matching local browser or system voice, if installed. Press **Esc** to dismiss the on-page result.

## Privacy, permissions and limits

Page translation is off until you enable a site. Chrome's permission is scoped to the current scheme and hostname, including its paths and ports. Hover waits briefly before sending text. The extension skips editable fields and works in the main page only, not in iframes, Chrome's own pages, the Chrome Web Store or the built-in PDF reader. It translates up to 500 characters at a time; the URL limit may be lower for some scripts.

When you request a translation, the extension sends the text and language codes to `translate.googleapis.com`, using the free, unofficial Google Translate endpoint, without a key, cookies or the originating page URL. This is not the official Cloud Translation API. The provider can change, rate-limit or stop the endpoint; no unlimited or guaranteed service is implied. Do not translate passwords or private text, and consider leaving hover off on sensitive sites. A small in-memory cache expires when the extension's service worker stops. The extension does not save translated text to disk, use analytics or sync your settings.

## Development and checks

The extension runs directly as annotated JavaScript; the development-only TypeScript checker validates every runtime script. No npm packages ship in the extension.

- `npm ci --ignore-scripts` then `npm run check` runs the type, syntax and unit checks (Node.js 22 or newer).
- `sh build.sh` runs the tests and packages the extension to `dist/hover-translate.zip` (`zip` and `unzip` required). Extract that ZIP to install via **Load unpacked**.
- GitHub Actions runs the type, syntax and unit checks in one job and skips site-only and README-only changes.
