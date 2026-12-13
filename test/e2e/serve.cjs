// Serve a built dist/ under a base path (like GitHub Pages does).
//   node test/e2e/serve.cjs [--dir dist] [--base /broodwar-archive/] [--port 4321]
// As a module: serve({dir, base, port}) -> Promise<http.Server> (port 0 = any free port).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function resolveFile(root, rel) {
  const target = path.join(root, path.normalize(rel));
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  for (const c of [target, path.join(target, 'index.html')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function serve({ dir = 'dist', base = '/', port = 0 } = {}) {
  const root = path.resolve(dir);
  const trimmed = base.replace(/^\/+|\/+$/g, '');
  const prefix = trimmed ? `/${trimmed}/` : '/';
  const server = http.createServer((req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end('bad request'); }
    const isBareDir = url.startsWith(prefix) && !url.endsWith('/') && !path.extname(url) && resolveFile(root, url.slice(prefix.length) + '/index.html');
    if (isBareDir) { res.writeHead(301, { location: url + '/' }); return res.end(); }
    const file = url.startsWith(prefix) ? resolveFile(root, url.slice(prefix.length)) : null;
    if (!file) {
      const notFound = resolveFile(root, '404.html');
      res.writeHead(404, { 'content-type': 'text/html' });
      return res.end(notFound ? fs.readFileSync(notFound) : 'not found');
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

module.exports = { serve };

if (require.main === module) {
  const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
  const base = arg('base', process.env.SITE_BASE ?? '/');
  serve({ dir: arg('dir', 'dist'), base, port: Number(arg('port', 4321)) }).then((s) => console.log(`serving on http://127.0.0.1:${s.address().port}${base}`));
}
