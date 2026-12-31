const puppeteer = require('/home/claude/reel/node_modules/puppeteer-core');
(async () => {
  const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const pg = await br.newPage(); await pg.setViewport({ width: 1920, height: 1080 });
  pg.on('pageerror', e => console.log('ERR', e.message));
  await pg.goto('file:///tmp/clip/p.html');
  const items = ['Y fueron acabados los cielos y la tierra, y todo su ornamento.', 'Y acabó Dios en el día séptimo su obra que hizo, y reposó el día séptimo de toda su obra que había hecho.'];
  for (const style of ['cine', 'minimal', 'spotify']) for (const m of [0, 2, 6]) {
    const th = { size: 13, upper: true, margin: { t: 6, r: m, b: 6, l: m }, shadow: { on: true, color: '#ffffff', blur: 18, x: 0, y: 0 }, flow: { on: true, style, unit: 'line', pos: 50 } };
    await pg.evaluate((th, items) => CP.renderMain(document.getElementById('o'), { theme: th, content: { kind: 'text', text: items[0], flow: { items, idx: 0 } } }, {}), th, items);
    await new Promise(r => setTimeout(r, 1200));
    const r = await pg.evaluate(() => { const L = document.querySelector('.fl-line.on'); if (!L) return null; const b = L.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(L); const rects = [...range.getClientRects()]; return { left: Math.round(Math.min(...rects.map(x => x.left))), right: Math.round(Math.max(...rects.map(x => x.right))) }; });
    console.log(style.padEnd(8), 'margen', String(m).padEnd(2), JSON.stringify(r), r && r.left >= 0 && r.right <= 1920 ? 'ok' : '← CORTA');
    if (style === 'cine' && m === 0) await pg.screenshot({ path: '/tmp/clip/cine0.png' });
  }
  await br.close();
})();
