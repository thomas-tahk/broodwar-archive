// Match page player (real catalog), at 375 and 1440: page weight before any tap, tap loads the chosen copy,
// copy switch changes the source, leaving a game stops its video, no YouTube request before a tap.
//   SITE_URL, OUT optional. Match under test: 2001-sky-osl/final (2 YouTube copies per game).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('yaml');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(require('node:os').tmpdir(), 'bw-player');
const MATCH = 'matches/2001-sky-osl/final/';
const games = parse(fs.readFileSync(path.join(__dirname, '../../catalog', MATCH.replace(/\/$/, '.yaml')), 'utf8')).games;
const idOf = (copy) => new URL(copy.url).searchParams.get('v');
const BUDGET = 500 * 1024;
const THIRD_PARTY_VIDEO = /youtube|ytimg|googlevideo|ggpht/;
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

async function measureBeforeTap(browser, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  let bytes = 0;
  const urls = new Map();
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await page.goto(base + MATCH, { waitUntil: 'networkidle' });
  const video = [...urls.values()].filter((u) => THIRD_PARTY_VIDEO.test(new URL(u).hostname));
  console.log(w, 'bytes before tap', bytes, `(${(bytes / 1024).toFixed(1)} KB)`, 'video requests', video.length);
  if (bytes >= BUDGET) fail(`${w}: ${bytes} bytes before tap, budget ${BUDGET}`);
  if (video.length) fail(`${w}: video host requested before a tap: ${video.join(', ')}`);
  await page.close();
}

async function drive(browser, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/compute-pressure|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/youtube-nocookie\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>stub player</p>' }));
  await page.goto(base + MATCH);
  const game1 = 'section.game[data-game="1"]';
  await page.waitForSelector(`${game1}:not([hidden]) .play`);
  if (await page.locator(`${game1} iframe`).count()) fail(`${w}: iframe present before tap`);

  await page.screenshot({ path: `${out}/player-facade-${w}.png`, fullPage: true });
  await page.click(`${game1} .play`);
  const src = await page.getAttribute(`${game1} iframe`, 'src');
  console.log(w, 'tap ->', src);
  if (!src.includes(idOf(games[0].copies[0]))) fail(`${w}: tap did not load game 1's first copy`);

  await page.click(`${game1} .cp button:nth-child(2)`);
  const switched = await page.getAttribute(`${game1} iframe`, 'src');
  console.log(w, 'switch ->', switched);
  if (!switched.includes(idOf(games[0].copies[1]))) fail(`${w}: copy switch did not change the source`);
  await page.screenshot({ path: `${out}/player-playing-${w}.png`, fullPage: true });

  await page.click('.gs button[data-game="2"]');
  if (await page.locator(`${game1} iframe`).count()) fail(`${w}: game 1 kept playing after switching to game 2`);
  const game2 = 'section.game[data-game="2"]';
  await page.click(`${game2} .cp button:nth-child(2)`);
  const beforeTap = await page.getAttribute(`${game2} .ply`, 'data-src');
  if (!beforeTap.includes(idOf(games[1].copies[1])) || await page.locator(`${game2} iframe`).count()) fail(`${w}: switching before a tap should only change the pending source`);

  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  if (sw > iw) fail(`${w}: horizontal overflow ${sw} > ${iw}`);
  if (errors.length) fail(`${w}: console errors ${errors.join(' | ')}`);
  await page.close();
}

// Up next: third place leads to the final; the final (last dated match) offers no match, never an undated one.
async function upNext(browser) {
  const page = await browser.newPage();
  await page.goto(`${base}matches/2001-sky-osl/third/`);
  const href = await page.getAttribute('section.game:not([hidden]) .un-match', 'href');
  if (!/matches\/2001-sky-osl\/final\/$/.test(href)) fail(`third -> ${href}, want final`);
  await page.goto(base + MATCH);
  const text = (await page.locator('section.game:not([hidden]) .upnext').innerText()).replace(/\s+/g, ' ');
  console.log('final up next ->', text);
  const another = await page.locator('section.game:not([hidden]) .un-game').count();
  if (another ? /Last match in/.test(text) : !/Last match in 2001 SKY OSL/.test(text)) fail(`final up next wording: ${text}`);
  if ((await page.locator('section.game:not([hidden]) a.un-match[href*="/matches/"]').count())) fail(`final offers a next match: ${text}`);
  await page.goto(`${base}${MATCH}#game-5`);
  const last = (await page.locator('#game-5 .upnext').innerText()).replace(/\s+/g, ' ');
  if (!/Last match in 2001 SKY OSL/.test(last) || /Up next\s*Game/i.test(last)) fail(`final's last game up next wording: ${last}`);
  await page.close();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    await measureBeforeTap(browser, w, h);
    await drive(browser, w, h);
  }
  await upNext(browser);
  await browser.close();
  console.log(process.exitCode ? 'player FAILED' : 'player ok', out);
})();
