// Deep links (the Player is a facade: the selected copy is the .ply's data-src until a tap mounts the iframe): a game-4 link from each source opens that game with its copy selected (real catalog).
//   SITE_URL, OUT optional. Match under test: 2001-sky-osl/final (Bo5, 2 copies per game).
const { launch } = require('./browser.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('yaml');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(require('node:os').tmpdir(), 'bw-deeplinks');
const MATCH = path.join(__dirname, '../../catalog/matches/2001-sky-osl/final.yaml');
const game4 = parse(fs.readFileSync(MATCH, 'utf8')).games.find((g) => g.set === 4);
const want = new URL(game4.copies[0].url).searchParams.get('v');
const target = 'matches/2001-sky-osl/final/#game-4';
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

async function assertGame4(page, label, shot) {
  await page.waitForURL(/\/matches\/2001-sky-osl\/final\/#game-4$/);
  await page.waitForSelector('section.game[data-game="4"]:not([hidden]) .ply[data-src*="youtube-nocookie.com/embed/"]');
  const visible = await page.locator('section.game:not([hidden])').evaluateAll((n) => n.map((s) => s.dataset.game));
  const pressed = await page.locator('.gs button[aria-pressed="true"]').evaluateAll((n) => n.map((b) => b.dataset.game));
  const src = await page.getAttribute('section.game[data-game="4"] .ply', 'data-src');
  const copy = await page.locator('section.game[data-game="4"] .cp button[aria-pressed="true"]').evaluateAll((n) => n.map((b) => b.dataset.embed));
  const ok = visible.join() === '4' && pressed.join() === '4' && src.includes(want) && copy.length === 1 && copy[0] === src;
  console.log(label, 'active', visible, 'picker', pressed, 'src has', want, src.includes(want), 'copy selected', copy.length);
  if (!ok) fail(`${label}: game 4 not active with its copy selected`);
  await page.click('section.game[data-game="4"] .play');
  const framed = await page.getAttribute('section.game[data-game="4"] iframe', 'src');
  if (!framed.startsWith(src)) fail(`${label}: tapped iframe ${framed} is not the selected copy ${src}`);
  if (shot) await page.screenshot({ path: shot });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  for (const [name, w, h] of [['375', 375, 812], ['1440', 1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    await page.route(/youtube-nocookie\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<p>stub</p>' }));
    page.on('console', (m) => m.type() === 'error' && !/compute-pressure/.test(m.text()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    const follow = async (label, url, locate) => {
      await page.goto(base + url);
      const link = locate(page);
      if ((await link.count()) === 0) return fail(`${name} ${label}: no game-4 link on ${url}`);
      await link.first().click();
      await assertGame4(page, `${name} ${label}`, `${out}/${label.replace(/\W+/g, '-')}-${name}.png`);
    };
    const linkTo = (p) => p.locator(`a[href$="${target}"]`);

    await follow('player page', 'players/garimto/', linkTo);
    await follow('map page', `maps/${game4.map}/`, linkTo);
    await follow('event gap grid', 'events/2001-sky-osl/', (p) => p.locator(`.gapgrid a.gcell[href$="${target}"]`));
    await page.goto(`${base}find/`);
    await page.waitForSelector('#ui:not([hidden]) .frow');
    await page.waitForFunction(() => !/loading \d+ more/.test(document.getElementById('count').textContent)); // all year shards in
    await page.fill('#q', 'garimto boxer');
    await page.waitForFunction(() => document.querySelectorAll('#results .frow').length > 0
      && [...document.querySelectorAll('#results .frow')].every((r) => /garimto|boxer/i.test(r.textContent)));
    const findLink = page.locator(`#results a[href$="${target}"]`);
    if ((await findLink.count()) === 0) fail(`${name} Find: no game-4 link`);
    else { await findLink.first().click(); await assertGame4(page, `${name} find`, `${out}/find-${name}.png`); }

    // Hash change on an already-open page, then back.
    await page.goto(`${base}matches/2001-sky-osl/final/#game-1`);
    await page.waitForSelector('section.game[data-game="1"]:not([hidden]) .ply[data-src]');
    await page.evaluate(() => { location.hash = '#game-4'; });
    await assertGame4(page, `${name} hashchange`);
    await page.goBack();
    await page.waitForSelector('section.game[data-game="1"]:not([hidden])');
    console.log(name, 'back -> game 1 active');

    // A non-game hash (e.g. #main from "Skip to main content") on first load: game 1 only, not every game.
    await page.goto('about:blank'); // a real first load, not a same-document hash change
    await page.goto(`${base}matches/2001-sky-osl/final/#main`);
    await page.waitForSelector('section.game:not([hidden])');
    const mainVisible = await page.locator('section.game:not([hidden])').evaluateAll((n) => n.map((s) => s.dataset.game));
    const mainPressed = await page.locator('.gs button[aria-pressed="true"]').evaluateAll((n) => n.map((b) => b.dataset.game));
    console.log(name, '#main -> visible', mainVisible, 'picker', mainPressed);
    if (mainVisible.join() !== '1' || mainPressed.join() !== '1') fail(`${name}: #main first load should show only game 1`);

    // The user's own controls still work after a deep link.
    await page.click('.gs button[data-game="2"]');
    await page.click('section.game[data-game="2"] .cp button:nth-child(2)');
    const pressed2 = await page.getAttribute('section.game[data-game="2"] .cp button:nth-child(2)', 'aria-pressed');
    if (pressed2 !== 'true') fail(`${name} copy picker broken after deep link`);
    // A non-game hash change on an open page (skip link) keeps the chosen game.
    await page.evaluate(() => { location.hash = '#main'; });
    const keptVisible = await page.locator('section.game:not([hidden])').evaluateAll((n) => n.map((s) => s.dataset.game));
    console.log(name, 'hash -> #main keeps', keptVisible);
    if (keptVisible.join() !== '2') fail(`${name}: #main hashchange should keep game 2, shows ${keptVisible}`);
    if (errors.length) fail(`${name} console errors: ${errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
  console.log(process.exitCode ? 'deeplinks FAILED' : 'deeplinks ok', out);
})();
