#!/usr/bin/env bash
# Descarga los ffmpeg que van dentro del instalador (ffmpeg-static b6.0)
set -e
cd "$(dirname "$0")/.."
mkdir -p bin/win32-x64 bin/darwin-arm64
curl -L -o bin/win32-x64/ffmpeg.exe.gz https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz
curl -L -o bin/darwin-arm64/ffmpeg.gz https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-darwin-arm64.gz
gunzip -f bin/win32-x64/ffmpeg.exe.gz bin/darwin-arm64/ffmpeg.gz
chmod +x bin/darwin-arm64/ffmpeg
echo listo
