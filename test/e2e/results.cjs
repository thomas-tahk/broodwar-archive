// e2e for the "Hide results" toggle on home, event, match, player, map, series, find at 375 and 1440.
// Real catalog (SITE_URL, OUT optional). Screenshots: header + match page in both states.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(os.tmpdir(), 'bw-results-screens');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const WIN_YELLOW = 'rgb(255, 225, 77)';
const TEXT_RES = [
  /(?<!parts? )(?<![\d.:\/-])\d{1,2}\s*[-–—]\s*\d{1,2}(?![\d:\/-])(?!\.\d)/i, // N-N score, any dash; "parts 1-2" (video parts) is not a score
  /\b(won|wins?|winners?|winning|beat|beats|defeated|lost|loss|champion\w*|victor\w*)\b/i,
  /\bResult:/,
];
const hrefs = (page, sel) => page.locator(sel).evaluateAll((as) => as.map((a) => a.href));

async function firstLink(page, hub, pattern) {
  await page.goto(base + hub);
  return (await hrefs(page, 'main a')).find((l) => pattern.test(l));
}

async function pickPages(page) {
  await page.goto(`${base}events/`);
  let event; let match;
  for (const link of (await hrefs(page, 'main a')).filter((l) => /\/events\/[^/]+\/$/.test(l))) {
    await page.goto(link);
    match = (await hrefs(page, 'a.row'))[0];
    if (match) { event = link; break; }
  }
  const player = await firstLink(page, 'players/', /\/players\/[^/]+\/$/);
  const map = await firstLink(page, 'maps/', /\/maps\/[^/]+\/$/);
  const series = await firstLink(page, '', /\/series\/[^/]+\/$/);
  return { home: base, event, match, player, map, series, find: `${base}find/` };
}

// Everything a reader could see that shows a result.
function leaks(page) {
  return page.evaluate(({ yellow, res }) => {
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const found = [];
    for (const el of document.querySelectorAll('main .win, main .res')) {
      if (!seen(el)) continue;
      if (!el.matches('.win') || getComputedStyle(el).color === yellow) found.push(`${el.className}: ${el.textContent.trim().slice(0, 30)}`);
    }
    // "Footage lost" is a copy grade and "date, winner or score" names a missing field; neither is a result.
    const text = document.querySelector('main').innerText.replace(/footage lost/gi, '').replace(/winner or score/gi, '');
    for (const [src, flags] of res) {
      const m = text.match(new RegExp(src, flags));
      if (m) found.push(`text: ...${text.slice(Math.max(0, m.index - 25), m.index + m[0].length + 10).replace(/\s+/g, ' ')}`);
    }
    return found;
  }, { yellow: WIN_YELLOW, res: TEXT_RES.map((r) => [r.source, r.flags]) });
}

// Every built page of the real catalog (dist/), hidden state: no visible result text.
function builtPages() {
  const dist = path.join(__dirname, '..', '..', 'dist');
  const found = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const full = path.join(d, f);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (f === 'index.html') found.push(path.relative(dist, d));
    }
  })(dist);
  return found.sort();
}

async function scanEveryPage(page, name) {
  const paths = builtPages();
  if (paths.length < 20) fail(`${name} only ${paths.length} built pages found`);
  for (const p of paths) {
    await page.goto(`${base}${p ? `${p}/` : ''}`);
    if (p === 'find') {
      await page.waitForSelector('#ui:not([hidden])', { timeout: 15000 }).catch(() => {});
      await page.fill('#q', 'BoxeR');
      await page.waitForSelector('#results li', { timeout: 10000 }).catch(() => {});
    }
    await page.evaluate(() => document.querySelectorAll('.season .panel[hidden]').forEach((x) => x.removeAttribute('hidden')));
    const l = await leaks(page);
    if (l.length) fail(`${name} /${p} leaks while hidden: ${l.join(' | ')}`);
  }
  console.log(name, 'scanned', paths.length, 'pages');
}

async function checkHidden(page, key, name, toggle) {
  // First paint: html class is present at domcontentloaded, before body scripts.
  await page.goto(page.__url, { waitUntil: 'commit' });
  await page.waitForLoadState('domcontentloaded');
  if (!(await page.evaluate(() => document.documentElement.classList.contains('hide-results')))) fail(`${name} ${key}: class missing at domcontentloaded (flash)`);
  await page.waitForLoadState('load');
  if (key === 'find') await page.waitForSelector('#results li', { timeout: 10000 }).catch(() => {});
  const l = await leaks(page);
  if (l.length) fail(`${name} ${key} leaks while hidden: ${l.join(' | ')}`);
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') fail(`${name} ${key} aria-pressed after reload`);
}

async function shoot(page, w, tag) {
  await page.screenshot({ path: `${out}/match-${tag}.png` });
  await page.screenshot({ path: `${out}/header-${tag}.png`, clip: { x: 0, y: 0, width: w, height: 160 } });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, w, h] of [['375', 375, 812], ['1440', 1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && !/fonts\.g|youtube|ERR_|Failed to load resource|compute-pressure/i.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    const pages = await pickPages(page);
    const toggle = page.locator('#rtoggle');

    await page.goto(pages.match);
    if ((await toggle.getAttribute('aria-pressed')) !== 'false') fail(`${name} default aria-pressed`);
    if ((await leaks(page)).length === 0) fail(`${name} match page shows no results by default (vacuous test)`);
    await shoot(page, w, `shown-${name}`);

    await page.goto(pages.home);
    await page.evaluate(() => document.getElementById('rtoggle').focus());
    await page.keyboard.press('Space');
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') fail(`${name} keyboard toggle did not set aria-pressed=true`);
    if ((await toggle.boundingBox()).height < 44) fail(`${name} toggle under 44px`);

    for (const [key, url] of Object.entries(pages)) {
      if (!url) { fail(`${name} no ${key} page found`); continue; }
      page.__url = url;
      await checkHidden(page, key, name, toggle);
      if (key === 'match') await shoot(page, w, `hidden-${name}`);
    }

    await scanEveryPage(page, name);

    await page.goto(pages.match);
    await toggle.click();
    if ((await toggle.getAttribute('aria-pressed')) !== 'false') fail(`${name} toggle off aria-pressed`);
    if ((await leaks(page)).length === 0) fail(`${name} results did not come back`);
    await page.reload();
    if ((await leaks(page)).length === 0) fail(`${name} results gone after reload when toggled off`);
    if (errors.length) fail(`${name} console errors: ${errors.join(' | ')}`);
    console.log(name, 'checked', Object.keys(pages).join(','));
    await ctx.close();
  }
  await browser.close();
})();
