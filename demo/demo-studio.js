// Demo online del estudio: cámara y audio simulados, y conexión con la ventana principal
(function () {
  const P = window.parent;
  // Cámara simulada: un escenario con luces y una persona en el púlpito
  const cam = document.createElement('canvas'); cam.width = 1280; cam.height = 720;
  const g = cam.getContext('2d');
  let t = 0;
  function scene() {
    t += 1 / 30;
    const W = 1280, H = 720;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0b0f1e'); bg.addColorStop(1, '#1c1424'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // pantalla LED de fondo
    const led = g.createLinearGradient(260, 0, 1020, 0); led.addColorStop(0, '#13335c'); led.addColorStop(.5 + Math.sin(t * .4) * .2, '#5a2a7a'); led.addColorStop(1, '#0d4d5c');
    g.fillStyle = led; g.fillRect(260, 70, 760, 300);
    // haces de luz
    for (let i = 0; i < 5; i++) {
      const x = 160 + i * 240, a = Math.sin(t * .7 + i) * .35;
      g.save(); g.translate(x, 0); g.rotate(a); const lg = g.createLinearGradient(0, 0, 0, 600); lg.addColorStop(0, 'rgba(160,200,255,.28)'); lg.addColorStop(1, 'rgba(160,200,255,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.lineTo(90, 600); g.lineTo(-90, 600); g.fill(); g.restore();
    }
    // escenario
    g.fillStyle = '#2a2230'; g.fillRect(0, 520, W, 200); g.fillStyle = '#3a3040'; g.fillRect(0, 512, W, 10);
    // persona (se mueve un poco)
    const px = 640 + Math.sin(t * .5) * 60;
    g.fillStyle = '#1a1a22'; g.beginPath(); g.ellipse(px, 300, 46, 54, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(px - 95, 520); g.quadraticCurveTo(px - 90, 360, px, 355); g.quadraticCurveTo(px + 90, 360, px + 95, 520); g.fill();
    // púlpito
    g.fillStyle = '#4a3a2c'; g.fillRect(560, 430, 160, 160); g.fillStyle = '#5c4a38'; g.fillRect(545, 420, 190, 18);
    // público (cabezas)
    g.fillStyle = '#08080c';
    for (let i = 0; i < 26; i++) { const x = i * 52 + (i % 2) * 20, y = 668 + (i % 3) * 12; g.beginPath(); g.ellipse(x, y, 26, 30, 0, 0, Math.PI * 2); g.fill(); g.fillRect(x - 34, y + 20, 68, 60); }
    requestAnimationFrame ? null : null;
  }
  setInterval(scene, 1000 / 30); scene();
  const camStream = cam.captureStream(30);

  // Audio simulado (un murmullo suave para que se mueva el vúmetro)
  function fakeAudio() {
    const ac = new AudioContext(), dest = ac.createMediaStreamDestination();
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.15 * (0.5 + 0.5 * Math.sin(i / 3000));
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(dest); src.start();
    return dest.stream;
  }
  const md = navigator.mediaDevices || (navigator.mediaDevices = {});
  md.getUserMedia = async c => c && c.video ? camStream : fakeAudio();
  md.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'demo-cam', label: 'Cámara de demostración' }, { kind: 'audioinput', deviceId: 'demo-mic', label: 'Mezcladora (demostración)' }];

  window.__demoCam = cam;   // el estudio dibuja este lienzo como cámara
  window.api = {
    dbGet: (n, d) => P.api.dbGet(n, d), dbSet: (n, o) => P.api.dbSet(n, o),
    sendKey: k => { if (/^(Arrow|Page| |F8|F9|F10|Escape)/.test(k.key)) P.handleKey(k); },
    importMedia: kind => P.api.importMedia(kind),
    captureSources: async () => [],
    streamStart: async () => ({ ok: false, error: 'En la demo online no se transmite ni se graba. En la app instalada este botón manda la imagen a YouTube/Facebook y graba el culto en la compu.' }),
    streamChunk: () => {}, streamStop: async () => true,
    openRecDir: async () => {}, streamEncoders: async () => ['libx264'], studioState: () => {}, sendRemote: () => {},
    onStreamStatus: () => {}, onStreamEnded: () => {}, onStudioCmd: () => {},
    onLive: cb => { P.__studioLive = cb; cb(P.__demoOut || {}); }
  };
})();
