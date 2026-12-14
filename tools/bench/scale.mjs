// npm run bench:scale: generate full-size synthetic catalog in a temp dir, build from it,
// check budgets in tools/bench/limits.json. Exit 1 listing every breach (2 if the run itself failed).
// Never touches catalog/.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { checkBudgets } from './budgets.js';

const REPO = path.resolve(import.meta.dirname, '../..');
const limits = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'limits.json'), 'utf8'));
// matches games copies players maps events items: the "Full" column of docs/chief/research/m3-scale.md
const FULL = ['20000', '50000', '100000', '2000', '400', '300', '5000'];
// Cloudflare Workers static assets: 20,000 files free, 100,000 on Workers Paid.
// Source: https://developers.cloudflare.com/workers/static-assets/ (limits page)
const CF_FREE_FILE_CAP = 20000;

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error(`FAILED: ${cmd} ${args.join(' ')}`);
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

// Find initial load = everything fetched before the first result can render: find/index.html, the _astro
// JS/CSS it references, manifest.json and ONE shard. The page fetches the newest year first (or the years in
// the URL), so the worst case is the largest shard. All gzipped. The remaining shards load after first paint.
function findInitialLoadGzip(dist) {
  const html = fs.readFileSync(path.join(dist, 'find', 'index.html'), 'utf8');
  const assets = [...html.matchAll(/(?:src|href)="[^"]*?(\/_astro\/[^"]+)"/g)].map((x) => path.join(dist, x[1]));
  const gz = (f) => zlib.gzipSync(fs.readFileSync(f)).length;
  const shards = fs.readdirSync(path.join(dist, 'find', 'shards')).map((f) => gz(path.join(dist, 'find', 'shards', f)));
  const files = [path.join(dist, 'find', 'manifest.json'), path.join(dist, 'find', 'index.html'), ...new Set(assets)];
  return files.reduce((n, f) => n + gz(f), 0) + Math.max(...shards);
}

function measure(dist, buildSeconds) {
  const files = walk(dist);
  const htmlPages = files.filter((f) => f.endsWith('.html')).map((f) => ({ path: '/' + path.relative(dist, f), bytes: fs.statSync(f).size }));
  return { htmlPages, findGzipBytes: findInitialLoadGzip(dist), fileCount: files.length, buildSeconds };
}

function report(m) {
  console.log(`\nfiles ${m.fileCount}, build ${m.buildSeconds.toFixed(0)} s, Find initial load gz ${(m.findGzipBytes / 1024).toFixed(1)} KB`);
  if (m.fileCount > CF_FREE_FILE_CAP) console.log('NOTE: over Cloudflare free cap (20,000 files): needs Workers Paid $5/mo');
  const breaches = checkBudgets(m, limits);
  console.log(breaches.length ? `\n${breaches.length} BUDGET BREACH(ES):\n` + breaches.map((b) => '  - ' + b).join('\n') : '\nAll budgets met.');
  return breaches.length ? 1 : 0;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwa-bench-'));
const catalog = path.join(tmp, 'catalog'); const dist = path.join(tmp, 'dist');
try {
  run('node', ['tools/bench/gen.mjs', catalog, ...FULL], { REPO });
  const t0 = performance.now();
  run('npm', ['run', 'build', '--', '--outDir', dist], { CATALOG_DIR: catalog });
  process.exitCode = report(measure(dist, (performance.now() - t0) / 1000));
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
