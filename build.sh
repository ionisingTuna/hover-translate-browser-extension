#!/bin/sh
set -eu
cd "$(dirname "$0")"
node --test core.test.mjs
for file in core.js worker.js content.js popup.js; do node --check "$file"; done
mkdir -p dist
archive="dist/hover-translate.zip"
rm -f "$archive"
zip -q -X "$archive" manifest.json core.js worker.js content.js popup.js popup.html popup.css icon16.png icon48.png icon128.png
unzip -tq "$archive"
printf 'Built %s\n' "$archive"
