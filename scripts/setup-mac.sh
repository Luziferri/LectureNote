#!/usr/bin/env bash
# LectureNote — one-time setup on macOS (Apple Silicon).
# Installs whisper.cpp (Metal) + ffmpeg, downloads the Whisper models and the npm dependencies.
set -euo pipefail

MODELS_DIR="$HOME/Library/Application Support/LectureNote/models"
HF="https://huggingface.co/ggerganov/whisper.cpp/resolve/main"

echo "==> Homebrew"
if ! command -v brew >/dev/null 2>&1; then
  echo "Homebrew is not installed. Install it first: https://brew.sh" >&2
  exit 1
fi

echo "==> whisper.cpp (whisper-cli + whisper-server, Metal acceleration) and ffmpeg"
brew install whisper-cpp ffmpeg

echo "==> Whisper models in $MODELS_DIR"
mkdir -p "$MODELS_DIR"
for m in base small; do
  f="ggml-$m.bin"
  if [ -f "$MODELS_DIR/$f" ]; then
    echo "    $f already exists"
  else
    echo "    downloading $f…"
    curl -L --fail --progress-bar -o "$MODELS_DIR/$f.part" "$HF/$f"
    mv "$MODELS_DIR/$f.part" "$MODELS_DIR/$f"
  fi
done

echo "==> npm dependencies"
cd "$(dirname "$0")/.."
npm install

echo
echo "Done. To open it in development mode:  npm run dev"
echo "To build the app (.dmg in release/):   npm run build:mac"
