// Issue #33 retry: the gap grid's "not catalogued" placeholders keep their text at 375 and 1440 px (the mobile
// compaction hides only the stage line, never these). Fixture catalog: fixture-league expects 6 games and has fewer.
// SITE_URL, OUT optional.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(os.tmpdir(), 'bw-gap-placeholders');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(`${base}events/fixture-league/`);
    const cells = await page.$$eval('.gcell.placeholder', (els) => els.map((el) => {
      const t = el.querySelector('span'); const b = t.getBoundingClientRect(); const c = el.getBoundingClientRect();
      return { text: t.textContent.trim(), w: Math.round(b.width), h: Math.round(b.height), inside: b.left >= c.left - 1 && b.right <= c.right + 1 };
    }));
    console.log(w, 'placeholder cells', JSON.stringify(cells));
    if (cells.length === 0) fail(`${w}: fixture-league has no placeholder cells to check`);
    for (const c of cells) if (!c.text || c.w < 20 || c.h < 8 || !c.inside) fail(`${w}: placeholder text is hidden or clipped: ${JSON.stringify(c)}`);
    await page.locator('section.gapview').screenshot({ path: `${out}/gap-placeholders-${w}.png` });
    await page.close();
  }
  await browser.close();
  console.log(process.exitCode ? 'gap-placeholders FAILED' : 'gap-placeholders ok', out);
})();
