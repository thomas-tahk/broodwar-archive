// Find on the real catalog: searching "BoxeR" returns results, clicking one opens that game; the winner
// stays in an identifiable element; with background years held back, nothing says "Nothing matches". SITE_URL, OUT optional.
const { chromium } = require('playwright');
const os = require('node:os');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || os.tmpdir();
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const loadedAll = (page) => page.waitForFunction(() => !/loading \d+ more/.test(document.getElementById('count').textContent));

// Hold every shard but 2015 (the newest) until release(), then check the half-loaded page tells the truth.
async function heldBackYears(browser) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/\/find\/shards\/(?!2015\.)[^/]+\.json$/, async (route) => { await gate; await route.continue(); });
  await page.goto(`${base}find/?map=incubus&player=garimto&year=1999,2015`);
  await page.waitForSelector('#ui:not([hidden])');
  const text = (sel) => page.textContent(sel);
  if (!(await page.isHidden('#none'))) fail('held: "Nothing matches" shown while years pending');
  if (!(await page.isVisible('#waiting'))) fail('held: no loading state while years pending');
  if (!/Showing 2015 first, loading \d+ more/.test(await text('#count'))) fail(`held: count line ${await text('#count')}`);
  const picked = await page.$eval('#f-player', (s) => s.options[s.selectedIndex].textContent);
  if (!/garimto/i.test(picked)) fail(`held: selected player not shown, select reads "${picked}"`);
  if (/year=1999/.test(page.url())) fail('held: stale ?year=1999 not pruned before full load');
  release();
  await loadedAll(page);
  console.log('held ok:', await text('#count'), page.url());
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h] of [['375', 375, 812], ['1440', 1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && !/compute-pressure/.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(`${base}find/`);
    await page.waitForSelector('#ui:not([hidden]) .frow');
    await loadedAll(page);

    await page.fill('#q', 'BoxeR');
    await page.waitForFunction(() => document.querySelectorAll('#results .frow').length > 0
      && [...document.querySelectorAll('#results .frow')].every((r) => /boxer/i.test(r.textContent)));
    const rows = await page.locator('#results .frow').count();
    const winners = await page.locator('#results .frow .sb .win').count();
    console.log(name, 'BoxeR rows', rows, 'winner marks', winners, await page.textContent('#count'));
    if (winners === 0) fail(`${name}: no .win element in BoxeR rows`);
    await page.screenshot({ path: `${out}/find-boxer-${name}.png` });

    const row = page.locator('#results a.row').first();
    const href = await row.getAttribute('href');
    await row.click();
    const want = new URL(href, page.url());
    await page.waitForURL((u) => u.pathname === want.pathname && u.hash === want.hash);
    await page.waitForSelector('section.game:not([hidden])');
    console.log(name, 'opened', page.url());
    if (!/#game-\d+$/.test(page.url())) fail(`${name}: opened ${page.url()} without a #game-N part`);
    if (errors.length) fail(`${name} console errors: ${errors.join(' | ')}`);
    await page.close();
  }
  await heldBackYears(browser);
  await browser.close();
  console.log(process.exitCode ? 'find FAILED' : 'find ok', out);
})();
