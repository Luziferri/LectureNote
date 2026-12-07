#!/usr/bin/env bash
# Update the installed LectureNote without reinstalling it (keeps macOS permissions).
# Builds the UI and copies the app code into ~/Library/Application Support/LectureNote/app-update.
# Then quit (⌘Q) and reopen LectureNote.
set -euo pipefail
cd "$(dirname "$0")/.."
DATA="${LN_USER_DATA:-$HOME/Library/Application Support/LectureNote}"
TARGET="$DATA/app-update"
STAGE="$DATA/app-update.new"

npx vite build >/dev/null
rm -rf "$STAGE" && mkdir -p "$STAGE/electron"
cp electron/*.cjs "$STAGE/electron/"
cp -R dist "$STAGE/dist"
cp package.json "$STAGE/package.json"
# native voice engine (sherpa-onnx) for "Distinguir vozes"
mkdir -p "$STAGE/node_modules"
for m in sherpa-onnx-node sherpa-onnx-darwin-arm64; do
  [ -d "node_modules/$m" ] && cp -R "node_modules/$m" "$STAGE/node_modules/$m"
done
VERSION=$(node -p "require('./package.json').version")
printf '{ "bootApi": 1, "version": "%s", "builtAt": "%s" }\n' "$VERSION" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$STAGE/update.json"

rm -rf "$TARGET.old"
[ -d "$TARGET" ] && mv "$TARGET" "$TARGET.old"
mv "$STAGE" "$TARGET"
rm -rf "$TARGET.old" "$DATA/app-update.failed" "$DATA/app-update.pending"
echo "Atualização pronta em: $TARGET"
echo "Fecha a LectureNote (⌘Q) e volta a abri-la."
