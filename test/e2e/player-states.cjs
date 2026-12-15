// Player states (player fixture catalog), at 375 and 1440: segment start on tap, archive.org copy,
// external-only, no copy, lost, up next, results markup.
//   SITE_URL, OUT optional. Fixture match fixture-player/states: games 1 YouTube+segment, 2 archive.org, 3 external, 4 none, 5 lost.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(require('node:os').tmpdir(), 'bw-player-states');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const game = (n) => `section.game[data-game="${n}"]`;

async function expectText(page, label, selector, pattern) {
  const text = (await page.locator(selector).first().innerText()).replace(/\s+/g, ' ');
  console.log(label, '->', text.slice(0, 120));
  if (!new RegExp(pattern.source, 'i').test(text)) fail(`${label}: "${text}" does not match ${pattern}`);
}

async function open(page, n) {
  await page.click(`.gs button[data-game="${n}"]`);
  await page.waitForSelector(`${game(n)}:not([hidden])`);
}

async function drive(browser, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/compute-pressure|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/youtube-nocookie\.com|archive\.org/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>stub player</p>' }));
  await page.goto(`${base}matches/fixture-player/states/`);
  const shot = (name) => page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });

  // Player comes straight after the hero: the first game's player starts above the fold at 375.
  const top = await page.locator(`${game(1)} .ply`).evaluate((n) => n.getBoundingClientRect().top + scrollY);
  console.log(w, 'player top', Math.round(top));
  console.log('LAYOUT', w, JSON.stringify(await page.evaluate(() => {
    const ply = document.querySelector('section.game[data-game="1"] .ply');
    const rows = [];
    for (let n = ply; n && n !== document.body; n = n.parentElement) {
      for (const sib of n.parentElement.children) {
        if (sib === n) break;
        const r = sib.getBoundingClientRect();
        rows.push([sib.tagName + '.' + sib.className, Math.round(r.top + scrollY), Math.round(r.height), getComputedStyle(sib).fontFamily.slice(0,40), (sib.innerText||'').slice(0,60)]);
      }
    }
    return { cw: document.documentElement.clientWidth, iw: innerWidth, scrollY, fonts: [...document.fonts].map(f => f.family + ':' + f.status), rows };
  })));
  if (w === 375 && top > 520) fail(`${w}: player starts at y=${Math.round(top)}`);

  // 1: tap loads the copy at its segment start (00:10:00 = 600 s); switching to the whole upload drops the start.
  await page.click(`${game(1)} .play`);
  const src = await page.getAttribute(`${game(1)} iframe`, 'src');
  console.log(w, 'game 1 tap ->', src);
  if (!/embed\/AAAAAAAAAAA\?start=600/.test(src)) fail(`${w}: segment start missing in ${src}`);
  await page.click(`${game(1)} .cp button:nth-child(2)`);
  const whole = await page.getAttribute(`${game(1)} iframe`, 'src');
  if (!/embed\/BBBBBBBBBBB/.test(whole) || /start=/.test(whole)) fail(`${w}: whole-upload copy wrong: ${whole}`);
  await expectText(page, `${w} up next (game 1)`, `${game(1)} .upnext`, /^Up next\s*Game 2 · Map Two$/i);
  if (await page.locator(`${game(1)} .upnext a.un-game[href="#game-2"]`).count() !== 1) fail(`${w}: up next link to game 2 missing`);
  await shot('state-youtube');

  // 2: archive.org copy plays from archive.org.
  await open(page, 2);
  await expectText(page, `${w} game 2 facade`, `${game(2)} .play`, /Game 2 · Map Two.*Plays from archive\.org/);
  await page.click(`${game(2)} .play`);
  if (!(await page.evaluate(() => document.activeElement?.tagName === 'IFRAME'))) fail(`${w}: focus not moved to the player after play`);
  if ((await page.getAttribute(`${game(2)} iframe`, 'src')) !== 'https://archive.org/embed/fixture-item?start=90') fail(`${w}: archive.org embed wrong`);
  await shot('state-archive');

  // 3: external-only copy cannot play here and says where it does.
  await open(page, 3);
  await expectText(page, `${w} game 3 external`, `${game(3)} .ext`, /Plays on example\.com, not here.*Open it on example\.com/);
  if ((await page.getAttribute(`${game(3)} .ext a.pbtn-link`, 'href')) !== 'https://example.com/video/external-3') fail(`${w}: external panel lacks its open link`);
  if (await page.locator(`${game(3)} .play`).isVisible()) fail(`${w}: external-only game shows a play button`);
  if (await page.locator(`${game(3)} [data-openlink]`).isVisible()) fail(`${w}: external game repeats the open link under the switcher`);
  await shot('state-external');

  // 4 and 5: designed empty states, each with an add-a-copy path.
  await open(page, 4);
  await expectText(page, `${w} game 4 none`, `${game(4)} .ply`, /No copy known yet.*No one has added a link for game 4 yet\./);
  const adds = await page.locator('a', { hasText: 'Add a copy of game 4' }).count();
  if (adds !== 1) fail(`${w}: expected one "Add a copy of game 4" button (What's missing owns it), found ${adds}`);
  await shot('state-none');
  await open(page, 5);
  await expectText(page, `${w} game 5 lost`, `${game(5)} .ply`, /Footage lost.*No known recording of game 5 survives\./);
  await expectText(page, `${w} up next (last game)`, `${game(5)} .upnext`, /That was the last game of this match.*Last match in Fixture Player States 2003\..*Back to Fixture Player States 2003/);
  await shot('state-lost');

  // Results are shown by default, in identifiable elements (#29 will hide these).
  const winners = await page.locator('.gs .res .winner').count();
  if (winners !== 5 || (await page.locator('.hero .sc').count()) !== 1) fail(`${w}: result markup missing (.res .winner x${winners})`);
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  if (sw > iw) fail(`${w}: horizontal overflow ${sw} > ${iw}`);
  if (errors.length) fail(`${w}: console errors ${errors.join(' | ')}`);
  await page.close();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  for (const [w, h] of [[375, 812], [1440, 900]]) await drive(browser, w, h);
  await browser.close();
  console.log(process.exitCode ? 'player-states FAILED' : 'player-states ok', out);
})();
