#!/usr/bin/env bash
# Publica una actualización de código para todas las compus (sin reinstalar).
# Uso: build/publish-update.sh "Qué cambió"   (antes subir "version" en package.json)
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
node build/make-update.js "$1"
gh release create "v$V" dist/update/icerc-update.zip dist/update/icerc-update.json --repo martinadels/icerc-presenter --title "ICERC Presenter $V" --notes "$1"
echo "Publicada v$V"
