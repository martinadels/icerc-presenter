#!/bin/bash
# Instalador de ICERC Presenter para Mac: copia la app a Aplicaciones y la habilita
cd "$(dirname "$0")"
APP="ICERC Presenter.app"
DEST="/Applications/$APP"
echo ""
echo "  Instalando ICERC Presenter…"
echo "  (tus canciones, cultos y escenas no se borran)"
echo ""
if [ ! -d "$APP" ]; then echo "  No encuentro '$APP' al lado de este instalador. Descomprimí el zip completo."; read -n1 -p "  Tocá una tecla para cerrar…"; exit 1; fi
osascript -e 'quit app "ICERC Presenter"' 2>/dev/null; sleep 1
rm -rf "$DEST"
cp -R "$APP" /Applications/ || { echo "  No se pudo copiar a Aplicaciones."; read -n1; exit 1; }
xattr -cr "$DEST"
codesign --force --sign - "$DEST/Contents/Resources/bin/ffmpeg" 2>/dev/null
codesign --force --deep --sign - "$DEST" 2>/dev/null
echo "  ¡Listo! Abriendo ICERC Presenter…"
open "$DEST"
sleep 2
osascript -e 'tell application "Terminal" to close (every window whose name contains "Instalar-en-Mac")' >/dev/null 2>&1 &
exit 0
