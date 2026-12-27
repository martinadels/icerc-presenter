# ICERC Presenter — notas para trabajar en el proyecto

App de escritorio Electron 33 para la iglesia ICERC de Martín (Buenos Aires). Hablarle en español rioplatense (voseo).
Windows (compu de la iglesia) y Mac (MacBook Air, Apple Silicon, macOS Tahoe).

## Estructura
- `src/boot.js` — entrada (package.json "main"). Si hay una actualización descargada en `userData/update/current.json`, carga el código desde ahí; si no, el instalado. Si una actualización no llega a abrir la ventana, vuelve a la anterior (`previous.json`) o a la instalada, y la marca en `failed.json`.
- `src/updater.js` — lee `icerc-update.json` del repositorio PÚBLICO `martinadels/icerc-presenter-updates` (rama main, vía raw.githubusercontent.com; constante UPDATES_REPO), descarga `icerc-update.zip`, verifica sha256 y lo deja listo para el próximo inicio. Este repositorio (código) es PRIVADO: Martín no quiere que le copien el programa. Nunca publicar código acá en lugares públicos.
- `src/main.js` (proceso principal, IPC, servidor http/ws :8090 para celular/OBS, ffmpeg), `src/preload.js`, `src/control.*` (pantalla de control), `src/render.js` (dibujo de proyector/retorno, global `CP`), `src/studio.*` (estudio de transmisión), `src/layout.js` (secciones movibles), `src/remote.html` (control celular), `src/share.js` (exportar/importar .icerc y respaldos).
- `demo/` — demo online (artifact claude.ai slug `2c414963-7932-40c8-895e-4cde919faedd`). Usa `demo-api.js` (window.api simulado); `control.js` igual al de la app pero con pdf.js por CDN.

## Publicar un arreglo (llega a todas las compus sin reinstalar)
1. Cambiar el código en `src/` y probar.
2. Subir `version` en `package.json` (ej. 1.5.2).
3. `build/publish-update.sh "Qué cambió"` → arma `icerc-update.zip` + `.json`, los sube al repo público `icerc-presenter-updates` y hace commit/push del código acá. Desde una sesión de Claude no se pueden crear Releases (403). La carpeta `updates/` de este repo quedó solo por la transición de la 1.5.5 (las compus 1.5.1–1.5.4 miraban acá).
`minShell` (en icercUpdate) solo se sube si el cambio necesita un instalador nuevo (otra versión de Electron, ffmpeg, dependencias nativas o cambios en boot.js/updater.js que la versión vieja no pueda cargar). En ese caso la app avisa y lleva al release para descargar el instalador.
Ojo: las dependencias de node (ws, qrcode, adm-zip, pdfjs-dist) se toman de la instalación; una actualización de código no puede agregar dependencias nuevas sin subir minShell.

## Instaladores
- `npm install`, `build/get-ffmpeg.sh`.
- Windows: `npx electron-builder --win dir --x64`, después `node build/win-icon.js "dist/win-unpacked/ICERC Presenter.exe" build/icon.ico <versión>` y `makensis -DVERSION=<versión> "-DOUTFILE=..." build/installer.nsi` (NSIS propio, sin wine).
- Mac: `npx electron-builder --mac zip --arm64`; se reempaqueta en zip con `build/Instalar-en-Mac.command` y un LEEME (app sin firmar: el instalador quita la cuarentena y la firma ad-hoc).
- Los instaladores pesan más de 100 MB (no entran en git): se le mandan a Martín por el chat, o él los sube a mano a Releases desde la web.

## Pruebas
Headless con `xvfb-run` + scripts de electron que hacen `require('src/main.js')` (o `src/boot.js` con un package.json de versión fija para probar actualizaciones).

## Antes de publicar una actualización
Correr `build/test-regresion.js` (prueba la Biblia, Esc/F8/F9/F10, flechas, culto, temas, configuración, retorno, estudio y control celular). Uso: `xvfb-run -a npx electron --no-sandbox build/test-regresion.js` (ajustar las rutas de arriba del archivo). Todo tiene que dar OK. En la 1.5.3 una línea pegada en el lugar equivocado rompió la Biblia sin que nadie lo notara.
Nunca usar `sed -i "$(grep -n ...)s/..."`: si el grep no encuentra nada, sed modifica TODAS las líneas.
