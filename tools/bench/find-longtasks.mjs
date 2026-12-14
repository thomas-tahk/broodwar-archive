// Main-thread cost of Find loading all year shards, full-size synthetic catalog, 4x CPU throttle.
//   node tools/bench/find-longtasks.mjs            generate + build the full-size catalog, then measure
//   node tools/bench/find-longtasks.mjs <dist>     measure an existing build (base path /broodwar-archive/)
// Prints long tasks (>50 ms) between first contentful paint and the last shard landing, as sum and max.
// Pre-#37 single-file baseline to stay under: 1.4 s total at 4x.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const REPO = path.resolve(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { serve } = require(path.join(REPO, 'test/e2e/serve.cjs'));
const FULL = ['20000', '50000', '100000', '2000', '400', '300', '5000'];
const base = '/broodwar-archive/';
const LIMIT_MS = 1400;

function buildFull(tmp) {
  const catalog = path.join(tmp, 'catalog'); const dist = path.join(tmp, 'dist');
  const run = (cmd, args, env) => { if (spawnSync(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: 'inherit' }).status !== 0) throw new Error(`FAILED: ${cmd}`); };
  run('node', ['tools/bench/gen.mjs', catalog, ...FULL], { REPO });
  run('npm', ['run', 'build', '--', '--outDir', dist], { CATALOG_DIR: catalog });
  return dist;
}

async function measure(dist) {
  const server = await serve({ dir: dist, base });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__lt = [];
    new PerformanceObserver((l) => window.__lt.push(...l.getEntries().map((e) => [e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
  });
  await page.goto(`http://127.0.0.1:${server.address().port}${base}find/`);
  await page.waitForFunction(() => /\d+ results?$/.test(document.getElementById('count')?.textContent ?? ''), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const { tasks, fcp } = await page.evaluate(() => ({ tasks: window.__lt, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0 }));
  await browser.close(); server.close();
  const after = tasks.filter(([start]) => start >= fcp);
  const sum = after.reduce((n, [, d]) => n + d, 0);
  const max = Math.max(0, ...after.map(([, d]) => d));
  console.log(`long tasks after FCP at 4x CPU: ${after.length} tasks, total ${(sum / 1000).toFixed(2)} s, longest ${Math.round(max)} ms`);
  if (sum > LIMIT_MS) { console.log(`FAIL: ${(sum / 1000).toFixed(2)} s is above the ${LIMIT_MS / 1000} s pre-#37 baseline`); process.exitCode = 1; }
  return sum;
}

const given = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bwa-lt-'));
try { await measure(given ? path.resolve(given) : buildFull(tmp)); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
