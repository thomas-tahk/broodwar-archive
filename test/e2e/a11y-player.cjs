// Issue #33 follow-ups #31, on the player fixture catalog at 375 and 1440 px: SITE_URL, OUT optional.
//   a single-copy game shows no copy picker | an external-only game offers exactly one "open on site" action | YouTube hosts read "YouTube" (m.youtube.com included).
// Fixture match fixture-player/states: game 1 = www.youtube.com + m.youtube.com copies, game 3 = external-only.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(os.tmpdir(), 'bw-a11y-player');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const game = (n) => `section.game[data-game="${n}"]`;
const EXTERNAL = 'https://example.com/video/external-3';

// Every visible control or link in the game that sends the user to the external copy.
const visibleOpeners = (page, n) => page.locator(`${game(n)} a[href="${EXTERNAL}"]`).evaluateAll((as) => as.filter((a) => a.getClientRects().length > 0 && getComputedStyle(a).visibility !== 'hidden').map((a) => a.textContent.trim()));

async function externalAction(page, w) {
  await page.click('.gs button[data-game="3"]');
  await page.waitForSelector(`${game(3)}:not([hidden])`);
  const openers = await visibleOpeners(page, 3);
  console.log(w, 'game 3 visible actions to the external copy:', JSON.stringify(openers));
  if (openers.length !== 1) fail(`${w}: external-only game shows ${openers.length} open actions: ${JSON.stringify(openers)}`);
  // One copy only: the copy picker ([hidden], but .cp is display:flex) must not show a lone "Fan upload" pill.
  if (await page.locator(`${game(3)} .cp`).isVisible()) fail(`${w}: game 3 shows a copy picker for a single copy: ${JSON.stringify(await page.locator(`${game(3)} .cp`).innerText())}`);
  if (!(await page.locator(`${game(3)} .ext a[href="${EXTERNAL}"]`).isVisible())) fail(`${w}: the one action is not the panel button`);
  await page.screenshot({ path: `${out}/external-single-action-${w}.png`, fullPage: true });
}

async function youtubeLabel(page, w) {
  await page.click('.gs button[data-game="1"]');
  await page.waitForSelector(`${game(1)}:not([hidden])`);
  const second = page.locator(`${game(1)} .cp button`).nth(1);
  await second.click();
  const label = (await page.locator(`${game(1)} [data-psrc]`).textContent()).trim();
  const link = (await page.locator(`${game(1)} [data-openlink]`).textContent()).trim();
  console.log(w, 'm.youtube.com copy label:', JSON.stringify(label), 'link:', JSON.stringify(link));
  if (label !== 'Plays from YouTube') fail(`${w}: label is "${label}"`);
  if (!/^Open on YouTube/.test(link)) fail(`${w}: open link says "${link}"`);
  const whole = await page.locator(`${game(1)}`).innerText();
  if (/m\.youtube\.com/.test(whole)) fail(`${w}: page still prints m.youtube.com`);
  await page.screenshot({ path: `${out}/youtube-label-${w}.png`, fullPage: true });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && !/compute-pressure|net::ERR/.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route(/youtube-nocookie\.com|archive\.org/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>stub player</p>' }));
    await page.goto(`${base}matches/fixture-player/states/`);
    await youtubeLabel(page, w);
    await externalAction(page, w);
    if (errors.length) fail(`${w}: console errors ${errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
  console.log(process.exitCode ? 'a11y-player FAILED' : 'a11y-player ok', out);
})();
