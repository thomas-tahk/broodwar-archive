// npm run e2e: build a small synthetic catalog big enough to page (tools/bench/gen.mjs), serve the build
// under /broodwar-archive/, run every test/e2e/*.cjs against it with SITE_URL set. Needs Playwright's chromium
// (npx playwright install chromium). Never touches catalog/ or dist/. Env OUT=<dir> keeps screenshots.
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const REPO = path.resolve(import.meta.dirname, '../..');
const BASE = '/broodwar-archive/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml' };
// matches games copies players maps events items: few events so each has > 100 matches, few players so each is hot
const SIZE = ['600', '1500', '3000', '30', '10', '3', '40'];

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new Error(`FAILED: ${cmd} ${args.join(' ')}`);
}

function serve(dist) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = rel.startsWith(BASE) ? path.join(dist, rel.slice(BASE.length)) : null;
      if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!file || !file.startsWith(dist) || !fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwa-e2e-'));
let server;
try {
  const catalog = path.join(tmp, 'catalog'); const dist = path.join(tmp, 'dist');
  run('node', ['tools/bench/gen.mjs', catalog, ...SIZE], { REPO });
  run('npm', ['run', 'build', '--', '--outDir', dist], { CATALOG_DIR: catalog });
  server = await serve(dist);
  const siteUrl = `http://127.0.0.1:${server.address().port}${BASE}`;
  const specs = fs.readdirSync(import.meta.dirname).filter((f) => f.endsWith('.cjs')).sort();
  for (const spec of specs) {
    console.log(`\n== ${spec}`);
    // async spawn: a sync one would block this process's event loop, and with it the static server
    const code = await new Promise((done) => spawn('node', [path.join(import.meta.dirname, spec)], { cwd: REPO, env: { ...process.env, SITE_URL: siteUrl }, stdio: 'inherit' }).on('close', done));
    if (code !== 0) process.exitCode = 1;
  }
  console.log(process.exitCode ? '\ne2e FAILED' : `\ne2e passed (${specs.length} spec files)`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
} finally {
  server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
