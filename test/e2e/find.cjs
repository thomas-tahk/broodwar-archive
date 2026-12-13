// Find on the real catalog: searching "BoxeR" returns results, clicking one opens that game; the winner
// stays in an identifiable element. SITE_URL, OUT optional.
const { chromium } = require('playwright');
const os = require('node:os');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || os.tmpdir();
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const loadedAll = (page) => page.waitForFunction(() => !/still loading/.test(document.getElementById('count').textContent));

(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h] of [['375', 375, 812], ['1280', 1280, 900]]) {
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
    await page.waitForURL(new RegExp(`${href.split('#')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    await page.waitForSelector('section.game:not([hidden])');
    console.log(name, 'opened', page.url());
    if (errors.length) fail(`${name} console errors: ${errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
  console.log(process.exitCode ? 'find FAILED' : 'find ok', out);
})();
