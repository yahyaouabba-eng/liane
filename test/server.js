// Serveur de test : fichiers statiques + faux Apps Script sur /api.
const http = require('http'); const fs = require('fs'); const path = require('path');
const { createGas } = require('./fake-gas');
function start(port) {
  const g = createGas(); g.ctx.installer();
  const i = g.logs.findIndex(l => l.includes('CLÉ ADMINISTRATEUR'));
  const adminKey = g.logs[i + 1];
  const root = path.join(__dirname, '..');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url.startsWith('/api')) {
      let b = ''; req.on('data', c => b += c); req.on('end', () => {
        const out = g.ctx.doPost({ postData: { contents: b } }).content;
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out);
      }); return;
    }
    if (req.url.startsWith('/js/config.js')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("window.LIANE_CONFIG = { apiUrl: '' };"); }
    let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(port, () => r({ srv, g, adminKey })));
}
module.exports = { start };
if (require.main === module) start(8080).then(({ adminKey }) => console.log('http://localhost:8080 admin=' + adminKey));
