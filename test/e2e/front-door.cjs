// Front door on the real catalog: the statement, search box and coverage numbers sit above the fold at 375px;
// searching "BoxeR" from home lands on Find with BoxeR results; every page type carries the four footer links. SITE_URL, OUT optional.
const { chromium } = require('playwright');
const os = require('node:os');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || os.tmpdir();
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const FOOTER = ['About', 'How grades work', 'Help fill the gaps', 'Source on GitHub'];
const VIEW = { width: 375, height: 812 };

async function aboveTheFold(browser) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(base);
  const boxes = {
    statement: page.getByText('Professional StarCraft: Brood War broadcasts'),
    search: page.getByRole('searchbox', { name: 'Search the archive' }),
    coverage: page.locator('dl.coverage'),
  };
  for (const [name, loc] of Object.entries(boxes)) {
    const box = await loc.boundingBox();
    if (!box) { fail(`fold: ${name} not rendered`); continue; }
    const bottom = Math.round(box.y + box.height);
    console.log('fold', name, 'bottom', bottom, 'of', VIEW.height);
    if (bottom > VIEW.height) fail(`fold: ${name} bottom ${bottom} > ${VIEW.height}`);
  }
  const nums = await page.locator('dl.coverage dd').allTextContents();
  if (nums.length < 4 || nums.some((n) => !n.trim())) fail(`fold: coverage numbers ${JSON.stringify(nums)}`);
  await page.screenshot({ path: `${out}/front-door-375.png` });
  await page.close();
}

async function searchFromHome(browser) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(base);
  await page.getByRole('searchbox', { name: 'Search the archive' }).fill('BoxeR');
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => u.pathname === `${new URL(base).pathname}find/` && u.searchParams.get('q') === 'BoxeR');
  await page.waitForSelector('#ui:not([hidden]) #results .frow');
  const rows = await page.locator('#results .frow').allTextContents();
  const boxer = rows.filter((r) => /boxer/i.test(r)).length;
  const typed = await page.inputValue('#q');
  console.log('search rows', rows.length, 'with BoxeR', boxer, 'box value', typed);
  if (boxer === 0) fail('search: no BoxeR row on Find after submit');
  if (typed !== 'BoxeR') fail('search: Find box not prefilled');
  await page.close();
}

// The first event (in listing order) that has a match page.
async function firstMatch(page) {
  await page.goto(`${base}events/`);
  const events = await page.$$eval('a', (as) => as.map((a) => a.href).filter((h) => /\/events\/[^/]+\/$/.test(h)));
  for (const url of events) {
    await page.goto(url);
    const found = await page.$$eval('a', (as) => as.map((a) => a.href).find((h) => /\/matches\/[^/]+\/[^/]+\/$/.test(h)));
    if (found) return found;
  }
  return undefined;
}

// One page of each type, found by following links like a user.
async function samplePages(page) {
  const first = async (url, pattern) => {
    await page.goto(url);
    const all = await page.$$eval('a', (as, p) => as.map((a) => a.href).filter((h) => new RegExp(p).test(h)), pattern);
    return all[0];
  };
  const event = await first(`${base}events/`, '/events/[^/]+/$');
  return {
    home: base, event, find: `${base}find/`, 'help-wanted': `${base}help-wanted/`, about: `${base}about/`, grades: `${base}how-grades-work/`,
    '404': `${base}no-such-page/`,
    match: await firstMatch(page),
    player: await first(`${base}players/`, '/players/[^/]+/$'),
    map: await first(`${base}maps/`, '/maps/[^/]+/$'),
    series: await first(base, '/series/[^/]+/$'),
    item: await first(base, '/items/[^/]+/$'),
    year: (await first(base, '/years/[^/]+/$')) ?? `${base}years/unknown/`,
  };
}

async function footers(browser) {
  const page = await browser.newPage({ viewport: VIEW });
  const sample = await samplePages(page);
  for (const [type, url] of Object.entries(sample)) {
    if (!url) { fail(`footer: no ${type} page found to sample`); continue; }
    await page.goto(url);
    const missing = [];
    for (const name of FOOTER) if ((await page.locator('footer.foot').getByRole('link', { name, exact: true }).count()) !== 1) missing.push(name);
    console.log('footer', type, missing.length ? `MISSING ${missing}` : 'ok');
    if (missing.length) fail(`footer: ${type} (${url}) lacks ${missing.join(', ')}`);
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  await aboveTheFold(browser);
  await searchFromHome(browser);
  await footers(browser);
  await browser.close();
  console.log(process.exitCode ? 'front-door FAILED' : 'front-door ok', out);
})();
