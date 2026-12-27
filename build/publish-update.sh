#!/usr/bin/env bash
# Publica una actualización de código para todas las compus (sin reinstalar).
# Uso: build/publish-update.sh "Qué cambió"   (antes subir "version" en package.json)
# Las compus leen updates/icerc-update.json de la rama main de este repositorio.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
node build/make-update.js "$1"
mkdir -p updates && cp dist/update/icerc-update.zip dist/update/icerc-update.json updates/
git add -A && git commit -m "Actualización $V: $1" && git push origin HEAD:main
echo "Publicada v$V (las compus la bajan en las próximas horas o con 'Buscar actualizaciones')"
