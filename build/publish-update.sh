#!/usr/bin/env bash
# Publica una actualización de código para todas las compus (sin reinstalar).
# Uso: build/publish-update.sh "Qué cambió"   (antes subir "version" en package.json)
# Las compus leen icerc-update.json del repositorio PÚBLICO martinadels/icerc-presenter-updates (rama main).
# Este repositorio (el código) es privado.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
node build/make-update.js "$1"
U=${UPDATES_DIR:-../icerc-presenter-updates}
[ -d "$U/.git" ] || git clone https://github.com/martinadels/icerc-presenter-updates "$U"
cp dist/update/icerc-update.zip dist/update/icerc-update.json "$U/"
(cd "$U" && git add -A && git commit -m "Actualización $V: $1" && git push origin HEAD:main)
git add -A && git commit -m "Versión $V: $1" && git push origin HEAD:main || true
echo "Publicada v$V"
