// Find on the pageable synthetic catalog (hundreds of results per year): a row focused while shards load must
// not drop focus to <body> when later shards push it past the first 100 rendered rows. SITE_URL optional.
const { chromium } = require('playwright');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  let release, first = null;
  const gate = new Promise((r) => { release = r; });
  await page.route(/\/find\/shards\/[^/]+\.json$/, async (route) => {
    const key = route.request().url().split('/').pop();
    first ??= key;
    if (key !== first) await gate;
    await route.continue();
  });
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results a.row');
  const row = page.locator('#results a.row').first();
  const href = await row.getAttribute('href');
  await row.focus();
  release();
  await page.waitForFunction(() => /^\d+ results?$/.test(document.getElementById('count').textContent));
  const rendered = await page.evaluate(() => document.querySelectorAll('#results a.row').length);
  const stillThere = (await page.locator(`#results a.row[href="${href}"]`).count()) > 0;
  const active = await page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('href') || document.activeElement?.tagName);
  console.log(`rows rendered ${rendered}, focused row still rendered: ${stillThere}, active element: ${active}`);
  if (active === 'BODY') fail('focus dropped to <body> when a shard landed');
  if (stillThere && active !== href) fail(`row still rendered but focus moved to ${active}`);
  if (!stillThere && active !== 'results-h') fail(`row gone; focus should be on the Results heading, is ${active}`);
  // "Show more" must not re-announce the count: the live region keeps its text.
  await page.waitForSelector('#more:not([hidden])');
  const before = await page.locator('#announce').textContent();
  await page.click('#more');
  await page.waitForFunction(() => document.querySelectorAll('#results a.row').length > 100);
  const after = await page.locator('#announce').textContent();
  console.log(`announce before Show more: "${before}", after: "${after}"`);
  if (after !== before) fail(`Show more changed the live region from "${before}" to "${after}"`);
  await browser.close();
  console.log(process.exitCode ? 'speed-scale FAILED' : 'speed-scale ok');
})();
