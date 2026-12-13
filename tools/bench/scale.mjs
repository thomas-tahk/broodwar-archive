// npm run bench:scale: generate full-size synthetic catalog in a temp dir, build from it,
// check budgets in tools/bench/limits.json. Exit 1 listing every breach. Never touches catalog/.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { checkBudgets } from './budgets.js';

const REPO = path.resolve(import.meta.dirname, '../..');
const limits = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'limits.json'), 'utf8'));
// matches games copies players maps events items: the "Full" column of docs/chief/research/m3-scale.md
const FULL = ['20000', '50000', '100000', '2000', '400', '300', '5000'];

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) { console.error(`FAILED: ${cmd} ${args.join(' ')}`); process.exit(2); }
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

function measure(dist, buildSeconds) {
  const files = walk(dist);
  const htmlPages = files.filter((f) => f.endsWith('.html')).map((f) => ({ path: '/' + path.relative(dist, f), bytes: fs.statSync(f).size }));
  const find = path.join(dist, 'find', 'records.json');
  return { htmlPages, findGzipBytes: zlib.gzipSync(fs.readFileSync(find)).length, fileCount: files.length, buildSeconds };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwa-bench-'));
const catalog = path.join(tmp, 'catalog'); const dist = path.join(tmp, 'dist');
try {
  run('node', ['tools/bench/gen.mjs', catalog, ...FULL], { REPO });
  const t0 = performance.now();
  run('npm', ['run', 'build', '--', '--outDir', dist], { CATALOG_DIR: catalog });
  const m = measure(dist, (performance.now() - t0) / 1000);
  console.log(`\nfiles ${m.fileCount}, build ${m.buildSeconds.toFixed(0)} s, find gz ${(m.findGzipBytes / 1024).toFixed(0)} KB`);
  const breaches = checkBudgets(m, limits);
  console.log(breaches.length ? `\n${breaches.length} BUDGET BREACH(ES):\n` + breaches.map((b) => '  - ' + b).join('\n') : '\nAll budgets met.');
  process.exitCode = breaches.length ? 1 : 0;
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
