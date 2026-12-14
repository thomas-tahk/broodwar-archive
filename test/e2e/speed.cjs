// Speed and load behaviour (real catalog). SITE_URL optional.
//  - Mobile (375, touch): home under 300 KB transferred; no Google Fonts requests; Barlow fonts come from the site;
//    no youtube/ytimg/googlevideo request before a tap, on every page type.
//  - Find: a failed shard does not leave "Nothing matches" next to the alert; a focused result row keeps focus when
//    a shard lands; the count live region changes once while loading.
const { chromium } = require('playwright');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const HOME_BUDGET = 300 * 1024;
const VIDEO_HOSTS = /youtube|ytimg|googlevideo|ggpht/;
const GOOGLE_FONTS = /fonts\.(googleapis|gstatic)\.com/;
const PAGES = ['', 'matches/2001-sky-osl/final/', 'events/', 'events/2001-sky-osl/', 'players/', 'maps/', 'series/osl/', 'find/', 'help-wanted/', 'how-grades-work/', 'items/boxer-yellow-rivalry-interview/'];
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

async function mobilePage(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  return context.newPage();
}

async function loadAndMeasure(browser, rel) {
  const page = await mobilePage(browser);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const urls = new Map();
  let bytes = 0;
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await page.goto(base + rel, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const all = [...urls.values()];
  const fonts = all.filter((u) => /\.woff2(\?|$)/.test(u));
  const hosts = (re) => all.filter((u) => re.test(new URL(u).hostname));
  await page.close();
  return { bytes, fonts, google: hosts(GOOGLE_FONTS), video: hosts(VIDEO_HOSTS) };
}

async function pageWeightAndHosts(browser) {
  for (const rel of PAGES) {
    const r = await loadAndMeasure(browser, rel);
    console.log(`/${rel}`.padEnd(48), `${(r.bytes / 1024).toFixed(1)} KB`, `fonts ${r.fonts.length}`);
    if (r.google.length) fail(`/${rel}: Google Fonts requested: ${r.google.join(', ')}`);
    if (r.video.length) fail(`/${rel}: video host requested before a tap: ${r.video.join(', ')}`);
    if (!r.fonts.every((u) => u.startsWith(new URL(base).origin))) fail(`/${rel}: font not served from the site: ${r.fonts.join(', ')}`);
    if (rel === '' && r.bytes >= HOME_BUDGET) fail(`home: ${r.bytes} bytes transferred, budget ${HOME_BUDGET}`);
    if (rel === '' && r.fonts.length === 0) fail('home: no site fonts were fetched (are the @font-face rules live?)');
  }
}

const loadedAll = (page) => page.waitForFunction(() => /^\d+ results?$/.test(document.getElementById('count').textContent));

// Fail every shard except the newest one: the alert shows, and the empty state must not claim "Nothing matches".
async function shardFailure(browser) {
  const page = await mobilePage(browser);
  await page.route(/\/find\/shards\/(?!2015\.)[^/]+\.json$/, (route) => route.abort());
  await page.goto(`${base}find/`);
  await page.waitForSelector('#failed:not([hidden])');
  await page.fill('#q', 'zzzznomatch');
  await page.waitForSelector('#none:not([hidden])');
  const text = await page.textContent('#none');
  console.log('failed shard, empty state reads:', text);
  if (/^Nothing matches/.test(text)) fail('#none still says "Nothing matches" beside the failure alert');
  if (!/years that loaded/.test(text)) fail(`#none does not say it is about the loaded years: ${text}`);
  await page.close();
}

// Two years fail, then "Try again" succeeds: the total must equal a fresh load (no shard counted twice).
async function retryCountsOnce(browser) {
  const fresh = await mobilePage(browser);
  await fresh.goto(`${base}find/`);
  await loadedAll(fresh);
  const want = await fresh.textContent('#count');
  await fresh.close();
  const page = await mobilePage(browser);
  let broken = true;
  await page.route(/\/find\/shards\/(2001|2007)\.json$/, (route) => (broken ? route.abort() : route.continue()));
  await page.goto(`${base}find/`);
  await page.waitForSelector('#failed:not([hidden])');
  broken = false;
  await page.click('#retry');
  await page.waitForSelector('#failed', { state: 'hidden' });
  await loadedAll(page);
  const got = await page.textContent('#count');
  console.log(`after retry: "${got}", fresh load: "${want}"`);
  if (got !== want) fail(`retry gives "${got}", a fresh load gives "${want}"`);
  await page.close();
}

// Hold every shard but the newest, focus a row, let the rest land: focus must stay on that row.
async function rowFocusSurvivesShard(browser) {
  const page = await mobilePage(browser);
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/\/find\/shards\/(?!2015\.)[^/]+\.json$/, async (route) => { await gate; await route.continue(); });
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results a.row');
  const row = page.locator('#results a.row').first();
  const href = await row.getAttribute('href');
  await row.focus();
  release();
  await loadedAll(page);
  const now = await page.evaluate(() => document.activeElement?.getAttribute?.('href') ?? document.activeElement?.tagName);
  console.log('row focus after shards landed:', now);
  if (now !== href) fail(`focus lost from the result row ${href}; active element is ${now}`);
  await page.close();
}

// Shards arrive spread over time; the announce region must change exactly once, to the final count.
async function liveRegionOnce(browser) {
  const page = await mobilePage(browser);
  let n = 0;
  await page.route(/\/find\/shards\/[^/]+\.json$/, async (route) => { await new Promise((r) => setTimeout(r, 120 * (n++ % 6))); await route.continue(); });
  await page.addInitScript(() => {
    window.__live = [];
    new MutationObserver((ms) => ms.forEach((m) => {
      const live = m.target.parentElement?.closest?.('[aria-live], [role=status], [role=alert]') ?? m.target.closest?.('[aria-live], [role=status], [role=alert]');
      if (live?.id === 'count' || live?.id === 'announce') window.__live.push([live.id, live.textContent]);
    })).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto(`${base}find/`);
  await loadedAll(page);
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => window.__live);
  console.log('live region updates while loading:', JSON.stringify(log));
  if (log.length !== 1) fail(`live region changed ${log.length} times while loading, wanted 1`);
  else if (!/^\d+ results?$/.test(log[0][1])) fail(`live region final text: ${log[0][1]}`);
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  await pageWeightAndHosts(browser);
  await shardFailure(browser);
  await retryCountsOnce(browser);
  await rowFocusSurvivesShard(browser);
  await liveRegionOnce(browser);
  await browser.close();
  console.log(process.exitCode ? 'speed FAILED' : 'speed ok');
})();
