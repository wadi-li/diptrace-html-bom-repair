#!/bin/sh
# Собирает автономный index.html из исходников src/
set -e
cd "$(dirname "$0")"
{ cat src/head.html; cat src/lz-string.js; echo; cat src/core.js; echo; cat src/ui.js; } > index.html
echo "index.html: $(wc -c < index.html) bytes"
