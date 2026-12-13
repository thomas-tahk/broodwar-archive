// e2e: paging on a player page and on help-wanted, driven with real clicks at 375 and 1440 wide.
// Run through `npm run e2e` (it builds a pageable catalog and sets SITE_URL). Screenshots go to OUT (default: a temp folder).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(os.tmpdir(), 'bw-screens');

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const currentPage = (page) => page.locator('nav.pager [aria-current="page"]').first().innerText();
const rangeText = (page) => page.locator('[data-range]').first().innerText();

async function pagerTargetsAreBigEnough(page) {
  const sizes = await page.locator('nav.pager a, nav.pager .cur').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height]));
  assert.ok(sizes.length > 0 && sizes.every(([w, h]) => w >= 44 && h >= 44), `pager tap targets under 44px: ${JSON.stringify(sizes)}`);
}

/** On a phone: Previous and Next share row 1 and the page numbers sit on their own row below. */
async function pagerRowsOnPhone(page) {
  if ((await page.viewportSize()).width > 640) return;
  const box = (sel) => page.locator(`nav.pager:not(.compact) ${sel}`).first().boundingBox();
  const [prev, next, nums] = [await box('.step:first-child'), await box('.step:last-child'), await box('ol')];
  assert.ok(Math.abs(prev.y - next.y) < 4, 'Previous and Next on one row');
  assert.ok(nums.y > prev.y + prev.height - 1, 'page numbers below Previous/Next');
}

/** Click Next and wait for the new page; false when there is no Next. */
async function followNext(page) {
  const next = page.locator('nav.pager a[rel="next"]');
  if (!(await next.count())) return false;
  const before = page.url();
  await next.first().click();
  await page.waitForURL((u) => u.href !== before);
  return true;
}

async function hottestPlayerLink(page) {
  await page.goto(`${base}players/`);
  const rows = await page.locator('a.row').evaluateAll((as) => as.map((a) => ({ href: a.href, n: Number(a.textContent.match(/(\d+) games?/)?.[1] ?? 0) })));
  return rows.sort((a, b) => b.n - a.n)[0];
}

async function playerPaging(page, name) {
  const hot = await hottestPlayerLink(page);
  assert.ok(hot.n > 200, `bench catalog has a player with 200+ games (got ${hot.n})`);
  await page.goto(hot.href);
  assert.equal(await page.locator('li.grow').count(), 100, 'page 1 lists 100 games');
  assert.equal(await currentPage(page), '1');
  assert.match(await rangeText(page), /^Showing games 1–100, newest/);
  assert.ok(await noOverflow(page), 'no horizontal scroll on page 1');
  await pagerTargetsAreBigEnough(page);
  await pagerRowsOnPhone(page);
  await page.screenshot({ path: `${out}/player-page1-${name}.png`, fullPage: false });
  const firstOnPage1 = await page.locator('li.grow a:text("Open match")').first().getAttribute('href');

  await page.locator('nav.pager a[rel="next"]').first().click();
  await page.waitForURL(/\/players\/[^/]+\/2\/$/);
  assert.equal(await currentPage(page), '2');
  assert.match(await rangeText(page), /^Showing games 101–200, newest/);
  assert.notEqual(await page.locator('li.grow a:text("Open match")').first().getAttribute('href'), firstOnPage1, 'page 2 shows other games');
  assert.ok(await noOverflow(page), 'no horizontal scroll on page 2');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); // the pager sits at the bottom
  await page.screenshot({ path: `${out}/player-page2-bottom-${name}.png` });

  await page.locator('nav.pager a[rel="prev"]').first().click();
  await page.waitForURL(new RegExp(`${new URL(hot.href).pathname}$`));
  assert.equal(await currentPage(page), '1');

  let games = 0; let guard = 0;
  for (;;) {
    games += await page.locator('li.grow').count();
    if (++guard > 200 || !(await followNext(page))) break;
  }
  assert.equal(games, hot.n, 'following Next from page 1 reaches every game exactly once');
  console.log(name, 'player paging ok:', hot.n, 'games over', guard, 'pages');

  await page.locator('li.grow a:text("Open match")').first().click();
  await page.waitForURL(/\/matches\//);
  assert.ok(await page.locator('h1, .hero').first().isVisible(), 'a match page opens from a paged row');
}

async function helpPaging(page, name) {
  await page.goto(`${base}help-wanted/`);
  await page.screenshot({ path: `${out}/help-index-${name}.png`, fullPage: false });
  const events = await page.locator('li[data-event] a.row').evaluateAll((as) => as.map((a) => ({
    href: a.href, complete: Boolean(a.querySelector('.done')), n: Number(a.querySelector('.info').textContent.match(/(\d+) matches? with gaps/)?.[1] ?? 0),
  })));
  assert.ok(events.length >= 3, 'help index lists events');
  for (const e of events) assert.equal(e.complete, !/\/help-wanted\//.test(e.href), `Complete chip only without gaps: ${e.href}`);
  const biggest = events.filter((e) => !e.complete).sort((a, b) => b.n - a.n)[0];
  assert.ok(biggest.n > 150, `an event with 150+ matches with gaps (got ${biggest.n})`);

  await page.locator(`li[data-event] a.row[href="${new URL(biggest.href).pathname}"]`).click();
  await page.waitForURL(/\/help-wanted\/[^/]+\/$/);
  assert.equal(await page.locator('li.helprow').count(), 100);
  assert.ok(await noOverflow(page), 'no horizontal scroll on help page 1');
  await pagerTargetsAreBigEnough(page);
  await page.screenshot({ path: `${out}/help-page1-${name}.png`, fullPage: false });

  await page.locator('nav.pager a[rel="next"]').first().click();
  await page.waitForURL(/\/help-wanted\/[^/]+\/2\/$/);
  assert.equal(await currentPage(page), '2');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.screenshot({ path: `${out}/help-page2-bottom-${name}.png` });
  await page.locator('nav.pager a[rel="prev"]').first().click();
  await page.waitForURL(/\/help-wanted\/[^/]+\/$/);

  const seen = [];
  for (let guard = 0; guard < 100; guard++) {
    seen.push(...(await page.locator('li.helprow').evaluateAll((lis) => lis.map((l) => l.dataset.record))));
    if (!(await followNext(page))) break;
  }
  assert.equal(seen.length, biggest.n, 'pages together list every gap record of the event');
  assert.equal(new Set(seen).size, seen.length, 'each record is listed once');
  console.log(name, 'help-wanted paging ok:', biggest.n, 'matches with gaps,', events.filter((e) => e.complete).length, 'complete events');
}

/** Every match page of the pageable build is reachable from home by plain links (no script, no search). */
async function everyMatchReachableFromHome() {
  const { matchReach } = await import('../../tools/crawl-links.mjs');
  const u = new URL(base);
  const reach = matchReach(path.join(__dirname, '..', '..', 'dist'), u.origin, u.pathname);
  assert.ok(reach.total >= 600, `pageable catalog has 600+ match pages (got ${reach.total})`);
  assert.equal(reach.reached, reach.total, `match pages not reachable from home: ${reach.missing.slice(0, 5).join(', ')}`);
  console.log('match pages reached from home:', reach.reached, 'of', reach.total);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  await everyMatchReachableFromHome();
  const browser = await chromium.launch();
  try {
    for (const [name, w, h] of [['375', 375, 812], ['1440', 1440, 900]]) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.route((url) => url.hostname !== new URL(base).hostname, (route) => route.abort()); // web fonts: tests need no network
      const errors = [];
      page.on('console', (m) => m.type() === 'error' && !/compute-pressure/.test(m.text()) && !/fonts\.(googleapis|gstatic)|ERR_/.test(m.text()) && errors.push(m.text()));
      page.on('pageerror', (e) => errors.push(String(e)));
      await playerPaging(page, name);
      await helpPaging(page, name);
      assert.deepEqual(errors, [], `console errors at ${name}`);
      await page.close();
    }
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
