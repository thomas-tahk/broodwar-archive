// Layout + accessibility pass (issue #33), real catalog, at 375 and 1440 px. SITE_URL, OUT optional.
//   players index has no stagger | "Add a copy" clears the legend | gap grid height bound at 375
//   player IDs keep their casing | no printed "Unknown" | Hangul carries lang=ko | skip link
//   contrast of input text, placeholder and control borders computed from styles.
// The external-action and YouTube-label checks need the player fixture: see a11y-player.cjs.
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = (process.env.SITE_URL || 'http://localhost:4321/broodwar-archive/').replace(/\/?$/, '/');
const out = process.env.OUT || path.join(os.tmpdir(), 'bw-a11y');
const fail = (msg) => { console.log('FAIL', msg); process.exitCode = 1; };
const VIEWS = [{ width: 375, height: 812 }, { width: 1440, height: 900 }];

// Gap grid at 375: the biggest real event (58 games) was ~3500 px (one tall cell per game); two compact columns give ~1720 px
// (~30 px per game). 1900 px leaves room for a few more games per page but still fails the old layout.
const GAP_MAX_375 = 1900;
// "Unknown" printed as a field value ("Map: Unknown", "Hangul unknown", a bare "Unknown"). Catalog prose that explains a judgement is not matched.
const UNKNOWN_AS_DATA = /(^|[:\u00b7|(]\s*)unknown\b.{0,20}|\b(date|map|format|result|stage|race|year|version|hangul|league|details) unknown\b/im;
const UI_CONTRAST = 3;
const TEXT_CONTRAST = 4.5;

const rgb = (css) => (css.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
const lum = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg) => { const a = fg[3] ?? 1; return [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a)); };
const hrefs = (page, sel) => page.$$eval(sel, (as) => [...new Set(as.map((a) => a.href))]);
// Find's facets sit behind a native disclosure on phones; checks that need them on screen open it (findFilters drives the real click).
const openFilters = (page) => page.evaluate(() => { const d = document.getElementById('filters'); if (d) d.open = true; });
const intersects = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function crawl(page) {
  await page.goto(`${base}events/`);
  const events = (await hrefs(page, 'a[href*="/events/"]')).filter((u) => u !== `${base}events/` && !/\/events\/\d+\/$/.test(u));
  const matches = [];
  for (const e of events) { await page.goto(e); matches.push(...(await hrefs(page, 'a[href*="/matches/"]'))); }
  await page.goto(`${base}players/`);
  const players = await hrefs(page, '.rows a[href*="/players/"]');
  await page.goto(`${base}maps/`);
  const maps = await hrefs(page, '.rows a[href*="/maps/"]');
  const extra = {};
  for (const [key, index, sel] of [['series', 'events/', 'a[href*="/series/"]'], ['items', '', 'a[href*="/items/"]'], ['help', 'help-wanted/', 'a[href*="/help-wanted/"]']]) {
    const found = new Set();
    for (const from of [`${base}${index}`, ...events.slice(0, 40), ...matches.slice(0, 40)]) { await page.goto(from); for (const u of await hrefs(page, sel)) found.add(u.split('#')[0]); }
    extra[key] = [...found].filter((u) => !u.endsWith(`/${key === 'help' ? 'help-wanted' : key}/`));
  }
  // Year pages exist only for years capped on the home page (none in the real catalog); the paging suite builds them.
  await page.goto(base);
  extra.years = (await hrefs(page, 'a[href*="/years/"]')).filter((u) => !u.endsWith('/years/'));
  return { ...extra, events, matches: [...new Set(matches.map((u) => u.split('#')[0]))], players, maps };
}

async function noStagger(page, w) {
  await page.goto(`${base}players/`);
  const boxes = await page.$$eval('.row.prow', (rows) => rows.map((r) => {
    const b = r.getBoundingClientRect(); const chip = r.querySelector('.rc').getBoundingClientRect();
    return { x: Math.round(b.x), w: Math.round(b.width), h: Math.round(b.height), chipX: Math.round(chip.x) };
  }));
  const uniq = (k) => new Set(boxes.map((b) => b[k]));
  console.log(w, 'players rows', boxes.length, 'x', [...uniq('x')], 'chipX', [...uniq('chipX')], 'h', [...uniq('h')]);
  if (boxes.length < 5) fail(`${w}: players index has ${boxes.length} rows`);
  if (uniq('x').size !== 1 || uniq('w').size !== 1) fail(`${w}: players rows differ in x/width`);
  if (uniq('chipX').size !== 1) fail(`${w}: race chips are staggered: ${[...uniq('chipX')]}`);
  if (Math.max(...uniq('h')) - Math.min(...uniq('h')) > 2) fail(`${w}: players row heights differ: ${[...uniq('h')]}`);
  await page.screenshot({ path: `${out}/players-${w}.png` });
}

async function gapVsLegend(page, w, events) {
  let cells = 0; let worst = 0;
  for (const e of events) {
    await page.goto(e);
    const help = await page.$$('.gapgrid .gap-help');
    const grid = await page.$('.gapgrid');
    if (!grid) continue;
    const gb = await grid.boundingBox();
    worst = Math.max(worst, gb.height);
    const others = [...(await page.$$('.gaplegend')), ...(await page.$$('.qlegend')), ...(await page.$$('.gapgrid .gcell'))];
    for (const h of help) {
      cells++;
      const hb = await h.boundingBox();
      if (hb.height < 44) fail(`${w}: "Add a copy" is ${Math.round(hb.height)} px tall on ${e}`);
      const cb = await h.evaluate((n) => n.previousElementSibling.getBoundingClientRect().toJSON());
      if (Math.abs(hb.y - (cb.y + cb.height)) > 2) fail(`${w}: "Add a copy" is not attached to its cell on ${e} (gap ${Math.round(hb.y - cb.y - cb.height)} px)`);
      for (const o of others) { const ob = await o.boundingBox(); if (ob && intersects(hb, ob)) fail(`${w}: "Add a copy" overlaps ${await o.evaluate((n) => n.className)} on ${e}`); }
    }
  }
  console.log(w, '"Add a copy" links checked', cells, 'tallest gap grid', Math.round(worst));
  if (cells === 0) fail(`${w}: no "Add a copy" link found to check`);
  if (w === 375 && worst > GAP_MAX_375) fail(`375: gap grid ${Math.round(worst)} px tall > ${GAP_MAX_375}`);
}

async function shootGap(page, w, events) {
  await page.goto(events.find((e) => /2001-coca-cola-osl/.test(e)) ?? events[0]);
  await page.locator('section.gapview').screenshot({ path: `${out}/gap-grid-${w}.png` });
}

async function casing(page, w, urls) {
  const { players, matches } = urls;
  // The match page is checked on the hero and the rows: copy titles are uploaders' own text (they may say BOXER).
  const checks = [[`${base}players/`, /BoxeR/, 'main'], [players.find((u) => /\/boxer\/$/.test(u)), /^BoxeR$/m, 'main'], [matches.find((u) => /sky-osl\/final/.test(u)) ?? matches[0], /BoxeR/, '.hero'], [base, /BoxeR vs /, 'main']];
  for (const [url, re, scope] of checks) {
    await page.goto(url);
    const text = await page.locator(scope).innerText();
    console.log(w, 'casing', url.replace(base, ''), re.test(text) && !/BOXER/.test(text) ? 'ok' : 'BAD');
    if (!re.test(text)) fail(`${w}: ${url} rendered text lacks ${re} (innerText applies text-transform)`);
    if (/BOXER/.test(text)) fail(`${w}: ${url} renders BOXER`);
  }
  await page.goto(base);
  await page.locator('.cards').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/casing-home-${w}.png` });
  await page.goto(players.find((u) => /\/boxer\/$/.test(u)));
  await page.screenshot({ path: `${out}/casing-player-${w}.png` });
}

// Visible text with an empty slot in a "a · b" line ("· ·", a leading or trailing "·"), or a raw kebab-case catalog key.
const RAW_KEYS = ['forum-thread', 'showmatch-vod', 'ogn-official', 'ogn-ai-upscale', 'fan-upload'];
function stray(text) {
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (/\u00b7\s*\u00b7/.test(line)) out.push(`has an empty slot in "${line}"`);
  }
  for (const key of RAW_KEYS) if (new RegExp(key, 'i').test(text)) out.push(`shows the raw key "${key}"`);
  return out;
}

// A dangling "·" is judged per element (textContent), not per rendered line: flex children print on their own lines.
const danglingDots = (page) => page.$$eval('main a, main li, main p, main small, main dd, main .info, main .when, main h1', (els) => els
  .map((e) => e.textContent.replace(/\s+/g, ' ').trim())
  .filter((t) => /^\u00b7|\u00b7$/.test(t)));

// Issue #38. Source notes use plain words, "Language: en" is spelt out, Sources bullets stay with the first line of a wrapped
// URL, and "Up next" never sits beside "Last match in" when another game follows. `polishSeen` proves each case was met.
const newPolishSeen = () => ({ fieldLabel: 0, language: 0, upnextGame: 0, upnextMatch: 0, wrapped: 0 });
async function polishProblems(page, seen) {
  const out = [];
  const lis = await page.$$eval('.sources li', (items) => items.map((li) => {
    const a = li.querySelector('a');
    const rects = a ? [...a.getClientRects()] : [];
    const lineH = parseFloat(getComputedStyle(li).lineHeight);
    const box = a ? a.getBoundingClientRect() : null;
    return {
      text: li.textContent.trim().slice(0, 40), field: li.firstChild?.nodeType === 3 && /^[^:]+:/.test(li.textContent),
      wrapped: !!box && box.height > lineH * 1.6,
      // the link's first line box must be a single line, level with the top of the li (where the bullet is drawn)
      firstLineH: rects[0]?.height, firstGap: rects[0] ? rects[0].top - li.getBoundingClientRect().top : 0, lineH,
    };
  }));
  for (const li of lis) {
    if (li.field) { seen.fieldLabel++; if (/^[a-z_]+:/.test(li.text)) out.push(`Sources shows the raw key in "${li.text}"`); }
    if (li.wrapped) seen.wrapped++;
    // (a field row starts with its label, so the link may legitimately start on the next line)
    if (!li.field && (li.firstLineH > li.lineH * 1.6 || li.firstGap > li.lineH)) out.push(`Sources bullet is not level with the first line of "${li.text}" (first line box ${Math.round(li.firstLineH)} px tall, ${Math.round(li.firstGap)} px below the li top)`);
  }
  const meta = await page.$$eval('main .meta', (ps) => ps.map((p) => p.textContent).filter((t) => /Language:/.test(t)));
  for (const t of meta) { seen.language++; if (/Language:\s*[a-z]{2}\b/.test(t)) out.push(`shows the language code in "${t.trim()}"`); }
  for (const t of await page.$$eval('nav.upnext', (ns) => ns.filter((n) => n.querySelector('.un-game')).map((n) => n.textContent))) {
    seen.upnextGame++;
    if (/Last match in/.test(t)) out.push(`Up next offers another game but also says "Last match in": ${t.replace(/\s+/g, ' ').trim()}`);
  }
  for (const m of await page.$$eval('nav.upnext a.un-match', (as) => as.filter((a) => /Next match/.test(a.textContent)).map((a) => ({ text: a.innerText, kids: a.children.length, wrapped: /^Next match:/.test(a.firstElementChild?.textContent ?? ''), lefts: [...(a.firstElementChild?.getClientRects() ?? [])].map((r) => r.left) })))) {
    seen.upnextMatch++;
    if (!/^Next match: \S/.test(m.text.replace(/\s+/g, ' '))) out.push(`"Next match" link lost the space after its label: "${m.text.replace(/\s+/g, ' ')}"`);
    if (m.kids !== 1 || !m.wrapped || Math.max(...m.lefts) - Math.min(...m.lefts) > 2) out.push(`"Next match" link is split into columns: "${m.text.replace(/\s+/g, ' ')}"`);
  }
  return out;
}

async function noUnknownAndKorean(page, w, urls) {
  const pages = [base, `${base}events/`, `${base}players/`, `${base}maps/`, `${base}help-wanted/`, ...urls.events, ...urls.players, ...urls.maps, ...urls.matches, ...urls.series, ...urls.years, ...urls.items, ...urls.help];
  let hangulNodes = 0;
  const polishSeen = newPolishSeen();
  for (const url of pages) {
    await page.goto(url);
    const text = await page.locator('main').innerText();
    const hit = text.match(UNKNOWN_AS_DATA);
    if (hit) fail(`${w}: ${url} prints "${hit[0].replace(/\s+/g, ' ')}"`);
    for (const problem of stray(text)) fail(`${w}: ${url} ${problem}`);
    for (const t of await danglingDots(page)) fail(`${w}: ${url} has a dangling separator in "${t}"`);
    for (const problem of await polishProblems(page, polishSeen)) fail(`${w}: ${url} ${problem}`);
    const bad = await page.evaluate(() => {
      const re = /[ᄀ-ᇿ㄰-㆏가-힯]/;
      const found = []; let n = 0;
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (!re.test(t.nodeValue)) continue;
        n++;
        if (!(t.parentElement.closest('[lang]')?.lang || '').startsWith('ko')) found.push(t.nodeValue.trim());
      }
      return { n, found };
    });
    hangulNodes += bad.n;
    if (bad.found.length) fail(`${w}: ${url} Hangul without lang=ko: ${bad.found.join(', ')}`);
  }
  console.log(w, 'polish cases met', JSON.stringify(polishSeen));
  if (Object.entries(polishSeen).some(([k, n]) => n === 0 && (k !== 'wrapped' || w <= 375))) fail(`${w}: a #38 case was never met: ${JSON.stringify(polishSeen)}`);
  console.log(w, 'pages scanned', pages.length, 'Hangul text nodes', hangulNodes);
  if (hangulNodes === 0) fail(`${w}: found no Hangul to check`);
}

// Find renders its rows in the browser: same terms as the static pages, no doubled "no copy" text, readable kind
// labels in the facets and rows, and (findLayout) the filters beside the results at desktop width.
async function findWording(page, w) {
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results .frow');
  await openFilters(page);
  const text = await page.locator('#results').innerText();
  const hit = text.match(UNKNOWN_AS_DATA) || text.match(/Date unknown|Stage unknown|Race unknown|Map unknown/i);
  if (hit) fail(`${w}: find rows print "${hit[0]}"`);
  const dup = await page.$$eval('#results .row', (rows) => rows.filter((r) => /no copy known/i.test(r.textContent)).length);
  if (dup) fail(`${w}: ${dup} find rows say "No copy known" next to the grade badge`);
  const srAll = await page.$$eval('#results .rc .sr', (els) => els.map((e) => e.textContent));
  if (srAll.some((t) => /unknown/i.test(t))) fail(`${w}: find race screen-reader text says unknown`);
  for (const problem of stray(await page.locator('#ui').innerText())) fail(`${w}: find ${problem}`);
  for (const kind of await page.$$eval('#f-kind button:not([disabled])', (bs) => bs.map((b) => b.dataset.value))) {
    await page.click(`#f-kind button[data-value="${kind}"]`);
    for (const problem of stray(await page.locator('#results').innerText())) fail(`${w}: find rows of kind ${kind} ${problem}`);
    await page.click(`#f-kind button[data-value="${kind}"]`);
  }
  console.log(w, 'find wording ok,', srAll.length, 'race labels');
}

// Find at desktop width: filters in a sidebar, first result above the fold; facet counts dimmer but readable.
async function findLayout(page, w) {
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results .frow');
  const g = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { filtersX: r('.findfilters').x, filtersRight: r('.findfilters').right, resultsX: r('#results').x, firstTop: r('#results .row').top, innerH: innerHeight };
  });
  console.log(w, 'find layout', JSON.stringify(g));
  if (w >= 1000) {
    if (g.firstTop >= g.innerH) fail(`${w}: first Find result starts at y=${Math.round(g.firstTop)}, below the fold (${g.innerH})`);
    if (g.resultsX < g.filtersRight) fail(`${w}: Find results are not beside the filters (results x ${Math.round(g.resultsX)} < filters right ${Math.round(g.filtersRight)})`);
  }
  await findRowsReadable(page, w);
  await openFilters(page);
  for (const [sel, label] of [['.chips button[aria-pressed="false"]:not([disabled]) .cnt', 'count'], ['.chips button[aria-pressed="true"] .cnt', 'count of a selected chip']]) {
    if (label !== 'count') await page.click('#f-year button:not([disabled])');
    const m = await page.locator(sel).first().evaluate((el) => {
      let bg = 'rgb(7, 18, 58)'; for (let n = el.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/^rgba\([^)]*,\s*0\)$/.test(c)) { bg = c; break; } }
      return { color: getComputedStyle(el).color, bg, label: el.parentElement.textContent };
    });
    const r = ratio(over(rgb(m.color), rgb(m.bg)), rgb(m.bg));
    console.log(w, label, `"${m.label}"`, r.toFixed(2));
    if (r < TEXT_CONTRAST) fail(`${w}: ${label} contrast ${r.toFixed(2)} < ${TEXT_CONTRAST}`);
  }
  const apart = await page.$$eval('.chips button .cnt', (cs) => cs.filter((c) => getComputedStyle(c).marginLeft === '0px').length);
  if (apart) fail(`${w}: ${apart} facet counts are not set apart from their labels`);
}

// The Results heading takes the site's focus ring (the Show more announce check is in speed-scale.cjs, which has enough rows to page).
async function findFocusAndMore(page, w) {
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results .frow');
  await page.keyboard.press('Tab');
  const ring = await page.$eval('#results-h', (h) => { h.focus(); const cs = getComputedStyle(h); return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor }; });
  console.log(w, 'results heading focus ring', JSON.stringify(ring));
  if (ring.style === 'auto' || ring.width !== '3px') fail(`${w}: Results heading focus ring is the browser default: ${JSON.stringify(ring)}`);
}

// Find at phone width (#38): facets collapse behind a native "Filters (n)" disclosure so results start on the first screen;
// at desktop the sidebar stays open. Opening it and picking a chip still works and keeps the count line honest.
async function findFilters(page, w) {
  await page.goto(`${base}find/?year=2001&kind=game`);
  await page.waitForSelector('#results .frow');
  const g = await page.evaluate(() => {
    const d = document.querySelector('#ui details.findfilt');
    const sum = d?.querySelector(':scope > summary');
    return { has: !!d, open: d?.open, summary: sum?.textContent.trim(), sumH: sum && sum.getBoundingClientRect().height, sumShown: sum && getComputedStyle(sum).display !== 'none', firstTop: document.querySelector('#results .row').getBoundingClientRect().top, innerH: innerHeight };
  });
  console.log(w, 'find filters', JSON.stringify(g));
  if (!g.has) return fail(`${w}: Find has no details.findfilt disclosure`);
  if (w >= 1000) {
    if (!g.open) fail(`${w}: Find filters are collapsed on desktop`);
    if (g.sumShown) fail(`${w}: Find "Filters" summary is shown beside the open desktop sidebar`);
    return;
  }
  if (g.open) fail(`${w}: Find filters start open on a phone`);
  if (!/^Filters \(2\)$/.test(g.summary)) fail(`${w}: summary reads "${g.summary}", want "Filters (2)" for year+type`);
  if (g.sumH < 44) fail(`${w}: Filters summary is ${Math.round(g.sumH)} px tall (needs 44)`);
  if (g.firstTop >= g.innerH) fail(`${w}: first Find result starts at y=${Math.round(g.firstTop)}, below the first screen (${g.innerH})`);
  await page.click('#ui details.findfilt > summary');
  const before = await page.textContent('#count');
  await page.click('#f-kind button[aria-pressed=true]');
  await page.waitForFunction((b) => document.getElementById('count').textContent !== b, before);
  const after = await page.$eval('#ui details.findfilt > summary', (s) => s.textContent.trim());
  if (after !== 'Filters (1)') fail(`${w}: after clearing the type the summary reads "${after}"`);
  if (!(await page.evaluate(() => document.activeElement?.dataset?.facet === 'kind'))) fail(`${w}: focus left the type chip after toggling it inside Filters`);
}

// Every Find row stays readable: a player name keeps clear of the "vs" box (>= 4px) and never spills out of its side;
// an item title uses the scoreboard's full width instead of one grid column; the scoreboard is never a sliver on desktop.
async function findRowsReadable(page, w) {
  const rows = await page.$$eval('#results .row .sb', (sbs) => sbs.map((sb) => {
    const box = sb.querySelector(':scope > b');
    const sides = [...sb.querySelectorAll(':scope > span')];
    const vs = box && box.getBoundingClientRect();
    const near = vs ? sides.filter((s) => { const r = s.getBoundingClientRect(); return r.right > vs.left - 4 && r.left < vs.right + 4; }).length : 0;
    const spill = sides.filter((s) => s.scrollWidth > s.clientWidth + 1).length;
    const width = sb.getBoundingClientRect().width;
    let squeezedTitle = false;
    if (!box && sb.firstChild?.nodeType === 3) {
      const r = document.createRange(); r.selectNodeContents(sb);
      squeezedTitle = r.getClientRects().length > 1 && r.getBoundingClientRect().width < width * 0.75;
    }
    return { text: sb.textContent.trim().slice(0, 40), near, spill, width, squeezedTitle };
  }));
  for (const r of rows) {
    if (r.near || r.spill) fail(`${w}: Find row "${r.text}" has a name touching the vs box or overflowing its side`);
    if (r.squeezedTitle) fail(`${w}: Find item row "${r.text}" title wraps in a narrow column instead of the full row`);
    if (w >= 1000 && r.width < 400) fail(`${w}: Find row "${r.text}" scoreboard is only ${Math.round(r.width)}px wide (squeezed)`);
  }
}

// The race matrix (#38 retry): the Find sidebar must not pick up the events-page grid. The matrix fills its column and no
// header, count or word inside it breaks across lines mid-word.
async function findMatrix(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${base}find/`);
  await page.waitForSelector('#results .frow');
  await openFilters(page);
  const m = await page.evaluate(() => {
    const mx = document.querySelector('.mx');
    const cap = parseFloat(getComputedStyle(mx).maxWidth) || Infinity; // the matrix is deliberately capped at 34rem
    const column = Math.min(document.querySelector('.findfilters').getBoundingClientRect().width, cap);
    const broken = [];
    for (const cell of mx.querySelectorAll(':scope > div, button')) {
      const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (t.parentElement.closest('.sr')) continue;
        for (const word of t.nodeValue.matchAll(/\S+/g)) {
          const r = document.createRange(); r.setStart(t, word.index); r.setEnd(t, word.index + word[0].length);
          if (r.getClientRects().length > 1) broken.push(word[0]);
        }
      }
    }
    return { mx: mx.getBoundingClientRect().width, column, broken };
  });
  console.log(width, 'find matrix', JSON.stringify(m));
  if (m.mx < m.column * 0.9) fail(`${width}: race matrix is ${Math.round(m.mx)} px in a ${Math.round(m.column)} px filter column (needs 90%)`);
  if (m.broken.length) fail(`${width}: race matrix words broken across lines: ${m.broken.join(', ')}`);
  await findRowsReadable(page, width);
  await page.close();
}

// The Korean line under a scoreboard name keeps a gap from the name's underline.
async function koreanGap(page, w, urls) {
  let checked = 0;
  for (const url of [...urls.matches.slice(0, 8), ...urls.events.slice(0, 3)]) {
    await page.goto(url);
    const gaps = await page.$$eval('.hero .pl', (pls) => pls.map((p) => { const a = p.querySelector('.plink'); const s = p.querySelector('small'); return a && s ? s.getBoundingClientRect().top - a.getBoundingClientRect().bottom : null; }).filter((g) => g !== null));
    for (const g of gaps) { checked++; if (g < 6) fail(`${w}: ${url} Korean line is ${Math.round(g)} px under the name (needs 6)`); }
  }
  console.log(w, 'name-to-Korean gaps checked', checked);
  if (checked === 0) fail(`${w}: no hero name with a Korean line to check`);
}

async function skipLink(page, w, urls) {
  for (const url of [base, `${base}players/`, urls.matches[0]]) {
    await page.goto(url);
    const idle = await page.locator('a.skip').evaluate((a) => a.getBoundingClientRect().bottom);
    if (idle > 0) fail(`${w}: skip link is visible before focus on ${url} (bottom ${idle})`);
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => ({ cls: document.activeElement.className, text: document.activeElement.textContent.trim(), top: document.activeElement.getBoundingClientRect().top }));
    if (first.cls !== 'skip' || !/skip to main/i.test(first.text)) fail(`${w}: first Tab on ${url} reached "${first.text}" not the skip link`);
    if (first.top < 0) fail(`${w}: skip link is not visible when focused (top ${first.top})`);
    if (url === base) await page.screenshot({ path: `${out}/skip-link-focused-${w}.png`, clip: { x: 0, y: 0, width: w, height: 120 } });
    await page.keyboard.press('Enter');
    const landed = await page.evaluate(() => ({ tag: document.activeElement.tagName, id: document.activeElement.id, hash: location.hash }));
    if (landed.tag !== 'MAIN' || landed.hash !== '#main') fail(`${w}: skip link on ${url} landed on ${landed.tag}#${landed.id} (${landed.hash})`);
  }
  console.log(w, 'skip link ok');
}

// Colour of the first opaque background up the tree; the page background when none.
const bgOf = (el) => { for (let n = el; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba?\([^)]*,\s*0\)$/.test(c) && c !== 'transparent') return c; } return getComputedStyle(document.body).backgroundColor; };

async function measureControl(page, selector) {
  return page.locator(selector).first().evaluate((el, bgSrc) => {
    const bgOf2 = new Function('el', `return (${bgSrc})(el)`);
    const cs = getComputedStyle(el);
    const ph = getComputedStyle(el, '::placeholder');
    return { color: cs.color, bg: bgOf2(el), page: getComputedStyle(document.body).backgroundColor, border: cs.borderTopColor, borderW: cs.borderTopWidth, placeholder: el.placeholder ? ph.color : null, phOpacity: el.placeholder ? ph.opacity : null };
  }, bgOf.toString());
}

async function ctlBorder(page, w, selector, label) {
  const m = await page.locator(selector).first().evaluate((el) => { const cs = getComputedStyle(el); return { border: cs.borderTopColor, bw: cs.borderTopWidth, page: getComputedStyle(document.body).backgroundColor }; });
  const r = ratio(over(rgb(m.border), rgb(m.page)), rgb(m.page));
  console.log(w, label, 'border', r.toFixed(2));
  if (r < UI_CONTRAST) fail(`${w}: ${label} border ${r.toFixed(2)} < ${UI_CONTRAST}`);
}

async function contrast(page, w, urls) {
  const targets = [[base, '#front-q', 'home search box'], [`${base}events/`, '.filters select', 'events filter select'], [`${base}find/`, '#q', 'find search box']];
  for (const [url, sel, label] of targets) {
    await page.goto(url);
    await page.waitForSelector(sel);
    const m = await measureControl(page, sel);
    const bg = rgb(m.bg); const pg = rgb(m.page);
    const text = ratio(over(rgb(m.color), bg), bg);
    const border = ratio(over(rgb(m.border), pg), pg);
    const ph = m.placeholder ? ratio(over(rgb(m.placeholder), bg), bg) : null;
    console.log(w, label, 'text', text.toFixed(2), 'border', border.toFixed(2), 'placeholder', ph?.toFixed(2) ?? 'n/a');
    if (text < TEXT_CONTRAST) fail(`${w}: ${label} text ${text.toFixed(2)} < ${TEXT_CONTRAST}`);
    if (border < UI_CONTRAST) fail(`${w}: ${label} border ${border.toFixed(2)} < ${UI_CONTRAST}`);
    if (ph !== null && ph < TEXT_CONTRAST) fail(`${w}: ${label} placeholder ${ph.toFixed(2)} < ${TEXT_CONTRAST}`);
  }
  await page.goto(`${base}find/`);
  await page.waitForSelector('#ui:not([hidden]) .chips button', { state: 'attached' });
  await openFilters(page);
  const chip = await measureControl(page, '.chips button[aria-pressed="false"]');
  const border = ratio(over(rgb(chip.border), rgb(chip.page)), rgb(chip.page));
  console.log(w, 'find filter chip border', border.toFixed(2));
  if (border < UI_CONTRAST) fail(`${w}: filter chip border ${border.toFixed(2)} < ${UI_CONTRAST}`);
  await page.click('.chips button');
  await page.waitForSelector('.mx button');
  await ctlBorder(page, w, '.mx button:not([aria-pressed="true"])', 'find matchup filter button');
  await page.screenshot({ path: `${out}/filters-find-${w}.png` });
  await page.goto(urls.matches.find((u) => /sky-osl\/final/.test(u)) ?? urls.matches[0]);
  await ctlBorder(page, w, '.gs button:not([aria-pressed="true"])', 'game switcher button');
  await page.goto(`${base}events/`);
  await page.screenshot({ path: `${out}/filters-events-${w}.png` });
  await page.goto(base);
  await page.focus('#front-q');
  await page.screenshot({ path: `${out}/input-focused-${w}.png`, clip: { x: 0, y: 200, width: w, height: 260 } });
}

// Copy details: no "—" rows; the "Open on" link's accessible name starts with its visible text (WCAG 2.5.3).
async function copyDetailsAndLabels(page, w, urls) {
  let links = 0;
  for (const url of urls.matches) {
    await page.goto(url);
    const bad = await page.$$eval('.copy dd', (dds) => dds.filter((d) => d.textContent.trim() === '\u2014').length);
    if (bad) fail(`${w}: ${url} has ${bad} copy-detail rows showing an empty dash`);
    const labels = await page.$$eval('a.watch', (as) => as.map((a) => ({ text: a.textContent.replace(/[\u2197\s]+$/, '').trim(), name: a.getAttribute('aria-label') || '' })));
    for (const l of labels) { links++; if (!l.name.toLowerCase().startsWith(l.text.toLowerCase())) fail(`${w}: ${url} link "${l.text}" has accessible name "${l.name}"`); }
  }
  console.log(w, 'open links label-in-name checked', links);
  if (links === 0) fail(`${w}: no a.watch links to check`);
}

// No empty <p class="meta">, and no row info that starts with a stray space.
async function emptyBits(page, w, urls) {
  for (const url of [...urls.events, `${base}events/`]) {
    await page.goto(url);
    const empty = await page.$$eval('p.meta', (ps) => ps.filter((p) => !p.textContent.trim()).length);
    if (empty) fail(`${w}: ${url} renders ${empty} empty p.meta`);
    const lead = await page.$$eval('.row .info', (is) => is.filter((i) => /^\s/.test(i.textContent)).length);
    if (lead) fail(`${w}: ${url} has ${lead} row info starting with a space`);
  }
}

async function drive(browser, viewport, urls) {
  const w = viewport.width;
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/compute-pressure|net::ERR/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route(/youtube-nocookie\.com|archive\.org/, (r) => r.abort());
  await noStagger(page, w);
  await gapVsLegend(page, w, urls.events);
  await shootGap(page, w, urls.events);
  await casing(page, w, urls);
  await noUnknownAndKorean(page, w, urls);
  await skipLink(page, w, urls);
  await findWording(page, w);
  await findLayout(page, w).catch((e) => fail(`${w}: Find layout check could not run: ${String(e).split("\n")[0]}`));
  await findFocusAndMore(page, w);
  await findFilters(page, w);
  await koreanGap(page, w, urls);
  await contrast(page, w, urls);
  await copyDetailsAndLabels(page, w, urls);
  await emptyBits(page, w, urls);
  if (errors.length) fail(`${w}: console errors ${errors.join(' | ')}`);
  await page.close();
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const probe = await browser.newPage();
  const urls = await crawl(probe);
  await probe.close();
  console.log('crawled', urls.series.length, 'series', urls.years.length, 'years', urls.items.length, 'items', urls.help.length, 'help-wanted events,', urls.events.length, 'events', urls.matches.length, 'matches', urls.players.length, 'players', urls.maps.length, 'maps');
  for (const v of VIEWS) await drive(browser, v, urls);
  for (const width of [375, 900, 1440]) await findMatrix(browser, width);
  await browser.close();
  console.log(process.exitCode ? 'a11y FAILED' : 'a11y ok', out);
})();
