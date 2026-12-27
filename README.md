# ICERC Presenter

Programa de proyección para la iglesia ICERC (estilo ProPresenter / Holyrics), para Windows y Mac.

- Canciones con acordes, Biblia (hasta 3 versiones), medios, anuncios, contadores, PDF y PowerPoint.
- Proyector, retorno con acordes, control desde el celular, página del predicador.
- Estudio de transmisión propio (escenas, lower thirds, YouTube / Facebook / RTMP, grabación).
- Letra desplazable estilo Spotify, temas, secciones movibles.

## Descargar

Los instaladores se instalan una sola vez (Windows: `ICERC-Presenter-Setup-1.5.1.exe`, Mac: `ICERC-Presenter-1.5.1-Mac.zip`). Después, las mejoras llegan solas.

## Actualizaciones

El programa revisa el repositorio público `icerc-presenter-updates` al abrirse y cada 6 horas. Cuando se publica una versión nueva,
la descarga sola y la aplica la próxima vez que se abre, sin reinstalar y sin tocar canciones ni configuración.
Si una actualización falla al abrir, vuelve sola a la última versión que funcionaba.

## Para desarrollar

```
npm install
build/get-ffmpeg.sh          # ffmpeg para los instaladores
npm start                    # abre el programa
```

Publicar un arreglo para todas las compus: subir `version` en `package.json` y correr
`build/publish-update.sh "Qué cambió"`.

Copyright (c) 2026 Martín. Todos los derechos reservados (ver LICENSE).
