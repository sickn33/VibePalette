#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

npm run validate:extension

VERSION="$(node -p "require('./package.json').version")"
ARCHIVE="dist/VibePalette-v${VERSION}.zip"
FILES=(
  manifest.json
  background.js
  popup.html
  popup.js
  color-utils.js
  settings.js
  export.js
  style.css
  fonts/DidactGothic-Regular.ttf
  fonts/PoiretOne-Regular.ttf
  fonts/OFL.txt
  icons/icon16.png
  icons/icon48.png
  icons/icon128.png
  LICENSE
  PRIVACY.md
  THIRD_PARTY_NOTICES.md
)

mkdir -p dist
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/vibepalette-package.XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

for file in "${FILES[@]}"; do
  mkdir -p "$STAGE_DIR/$(dirname "$file")"
  cp "$file" "$STAGE_DIR/$file"
  touch -t 198001010000 "$STAGE_DIR/$file"
done

node scripts/validate-extension.mjs "$STAGE_DIR"

rm -f "$ARCHIVE"
(
  cd "$STAGE_DIR"
  printf '%s\n' "${FILES[@]}" | LC_ALL=C sort | zip -X -q "$ROOT/$ARCHIVE" -@
)
unzip -t "$ARCHIVE" >/dev/null

echo "Created $ARCHIVE"
