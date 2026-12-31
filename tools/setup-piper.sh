#!/usr/bin/env bash
# Downloads Piper (offline neural text-to-speech) and voices into <repo>/.piper  (Linux x86_64/aarch64, macOS x64)
# Usage:  bash tools/setup-piper.sh [voice ...]      e.g. bash tools/setup-piper.sh en_US-lessac-medium fr_FR-siwis-medium
set -euo pipefail
if [ $# -gt 0 ]; then VOICES=("$@"); else VOICES=(en_US-lessac-medium fr_FR-siwis-medium); fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)/.piper"
mkdir -p "$ROOT/voices"
REL=https://github.com/rhasspy/piper/releases/download/2023.11.14-2

if [ ! -x "$ROOT/piper/piper" ]; then
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64)  PKG=piper_linux_x86_64.tar.gz ;;
    Linux-aarch64) PKG=piper_linux_aarch64.tar.gz ;;
    Darwin-*)      PKG=piper_macos_x64.tar.gz ;;
    *) echo "Unsupported platform: $(uname -s)-$(uname -m)"; exit 1 ;;
  esac
  echo "Downloading $PKG..."
  curl -fsSL "$REL/$PKG" | tar -xz -C "$ROOT"
fi

BASE=https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0
for v in "${VOICES[@]}"; do
  IFS=- read -r locale name quality <<< "$v"
  lang="${locale%%_*}"
  for ext in .onnx .onnx.json; do
    out="$ROOT/voices/$v$ext"
    [ -f "$out" ] || { echo "Downloading voice $v$ext..."; curl -fsSL -o "$out" "$BASE/$lang/$locale/$name/$quality/$v$ext"; }
  done
done
echo "Piper ready in $ROOT"
echo "Test: echo 'Hello from Piper.' | \"$ROOT/piper/piper\" --model \"$ROOT/voices/${VOICES[0]}.onnx\" --output_file test.wav"
