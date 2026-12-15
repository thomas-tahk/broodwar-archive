// Build (unless --no-build), serve dist/ under SITE_BASE, screenshot 6 pages at 375 and 1440, fail on console errors.
//   node .claude/skills/verify/scripts/shoot.cjs [--out DIR] [--no-build]    (env SITE_BASE, default /broodwar-archive/)
// Exit 0 only if every page loaded (HTTP 200), had 0 console/page errors, and did not overflow horizontally.
const { launch } = require('../../../../test/e2e/browser.cjs');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { serve } = require('../../../../test/e2e/serve.cjs');

const root = path.join(__dirname, '..', '..', '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const base = process.env.SITE_BASE ?? '/broodwar-archive/';
const out = path.resolve(arg('out', path.join(root, 'verify-out')));
const WIDTHS = [[375, 812], [1440, 900]];
// Third-party noise we do not own (YouTube embed permissions-policy), same filter as test/e2e/screens.cjs.
const IGNORED = /compute-pressure/;

// Discover one real example of each page type by following links, like a user would.
async function discover(page, site) {
  const href = (sel) => page.locator(sel).first().getAttribute('href').then((h) => new URL(h, page.url()).href);
  await page.goto(site);
  const sky = page.locator('.years a.band[href*="2001-sky-osl"]'); // that event's final has a video embed
  const event = await (await sky.count() ? sky : page.locator('.years a.band')).first().getAttribute('href').then((h) => new URL(h, page.url()).href);
  await page.goto(event);
  const match = await href('a.btn');
  const player = await (async () => { await page.goto(`${site}players/`); return href('a.row'); })();
  const map = await (async () => { await page.goto(`${site}maps/`); return href('a.row'); })();
  return [['home', site], ['event', event], ['match', match], ['player', player], ['map', map], ['find', `${site}find/`]];
}

async function shoot(browser, [width, height], pages) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !IGNORED.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  let bad = 0;
  for (const [name, url] of pages) {
    errors.length = 0;
    const res = await page.goto(url);
    await page.waitForLoadState('networkidle').catch(() => {});
    if (name === 'match') await page.waitForSelector('section.game:not([hidden]) .ply .play', { timeout: 15000 }); // the facade button; the iframe only loads on click
    const file = path.join(out, `${name}-${width}.png`);
    await page.screenshot({ path: file, fullPage: true });
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    const ok = res.status() === 200 && errors.length === 0 && sw <= iw;
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${width} status=${res.status()} errors=${errors.length} scrollWidth=${sw}/${iw} ${file}`);
    errors.forEach((e) => console.log('     console error:', e));
  }
  await page.close();
  return bad;
}

(async () => {
  if (!process.argv.includes('--no-build') && spawnSync('npx', ['astro', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, SITE_BASE: base } }).status !== 0) process.exit(1);
  fs.mkdirSync(out, { recursive: true });
  const server = await serve({ dir: path.join(root, 'dist'), base });
  const site = `http://127.0.0.1:${server.address().port}${base}`;
  const browser = await launch();
  let bad = 0;
  try {
    const scout = await browser.newPage();
    const pages = await discover(scout, site);
    await scout.close();
    for (const size of WIDTHS) bad += await shoot(browser, size, pages);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(bad ? `\n${bad} page(s) FAILED` : `\nall pages OK; screenshots in ${out}`);
  process.exit(bad ? 1 : 0);
})();
