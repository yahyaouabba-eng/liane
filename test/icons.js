const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const s of [180, 192, 512]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<body style="margin:0"><div style="width:${s}px;height:${s}px;background:linear-gradient(135deg,#0f5c60,#0b3d41);display:grid;place-items:center">
    <svg width="${s*0.62}" height="${s*0.45}" viewBox="0 0 30 22"><circle cx="10" cy="11" r="8" fill="none" stroke="#7cc7c0" stroke-width="3.6"/><circle cx="19" cy="11" r="8" fill="none" stroke="#ff8a5b" stroke-width="3.6"/></svg></div></body>`);
    await p.screenshot({ path: path.join(__dirname, '..', 'icons', `icon-${s}.png`) });
  }
  await b.close();
})();
