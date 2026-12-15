import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCatalog } from '../tools/catalog/load.js';
import { bestGrade } from '../tools/catalog/grades.js';
const GRADE_WORDS = { A: 'Original', B: 'Re-encode', C: 'Degraded', D: 'Damaged', X: 'Footage lost' };

const FIXTURE = 'test/fixtures/catalog';
const BASE = '/broodwar-archive/';
// Own outDir (never the repo's dist/); every temp dir is removed in after().
const tmpDirs = [];
const tmp = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); tmpDirs.push(d); return d; };
let outDir;
after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });
const read = (p) => fs.readFileSync(`${outDir}/${p}/index.html`, 'utf8');

/** Find data as the page sees it: manifest labels plus every shard's records, concatenated. */
const readFind = () => {
  const manifest = JSON.parse(fs.readFileSync(`${outDir}/find/manifest.json`, 'utf8'));
  const records = manifest.shards.flatMap(({ key }) => JSON.parse(fs.readFileSync(`${outDir}/find/shards/${key}.json`, 'utf8')));
  return { records, labels: manifest.labels, manifest };
};
const build = (catalogDir) => {
  outDir = tmp('bw-out-');
  execSync(`npm run build -- --outDir ${outDir}`, { env: { ...process.env, CATALOG_DIR: catalogDir }, stdio: 'pipe' });
};
const copyFixture = () => {
  const dir = tmp('bw-cat-');
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
};
const has = (html, text) => assert.ok(html.includes(text), `missing: ${text}`);
const esc = (s) => s.replace(/&/g, '&amp;');

const cat = loadCatalog(FIXTURE);
const mapsById = new Map(cat.maps.map((m) => [m.id, m]));
const playersById = new Map(cat.players.map((p) => [p.id, p]));

test('fixture catalog renders everything it knows', async (t) => {
  build(FIXTURE);

  await t.test('footer links to the repo on every page', () => {
    const pages = ['', ...cat.events.map((e) => `events/${e.id}`), ...cat.matches.map((m) => `matches/${m.event}/${m.id}`)];
    for (const p of pages) {
      const html = read(p);
      has(html, `href="${BASE}help-wanted/"`);
      for (const k of ["events", "players", "maps", "help-wanted"]) has(html, `href="${BASE}${k}/"`);
      has(html, 'Help wanted');
      has(html, `href="${BASE}about/"`);
      has(html, `href="${BASE}how-grades-work/"`);
      assert.ok(!html.includes('No video is hosted'), 'old link-only footer text is gone');
      has(html, 'href="https://github.com/thomas-tahk/broodwar-archive"');
      has(html, 'Source on GitHub');
    }
  });

  await t.test('home coverage numbers equal the catalog counts; search form targets Find with ?q=', () => {
    const games = cat.matches.flatMap((m) => m.games ?? []);
    const good = games.filter((g) => bestGrade(g) && bestGrade(g) !== 'D' && bestGrade(g) !== 'X').length;
    const html = read('');
    for (const [label, n] of [['Events', cat.events.length], ['Matches', cat.matches.length], ['Games', games.length], ['Players', cat.players.length]]) {
      has(html, `<dt>${label}</dt><dd>${n}</dd>`);
    }
    has(html, `Games with a good copy</a></dt><dd>${Math.round((good / games.length) * 100)}%</dd>`);
    assert.match(html, new RegExp(`<form[^>]*action="${BASE}find/"[^>]*method="get"`));
    has(html, 'name="q"');
  });

  await t.test('about and grades pages exist with title, description and canonical', () => {
    for (const [p, title, desc] of [['about', 'About', 'What the Brood War Archive is'], ['how-grades-work', 'How grades work', 'What the quality grades mean']]) {
      const html = read(p);
      has(html, `<title>${title} · Brood War Archive</title>`);
      has(html, `<meta name="description" content="${desc}`);
      has(html, `<link rel="canonical" href="https://thomas-tahk.github.io${BASE}${p}/"`);
    }
  });

  await t.test('grades page lists every grade the code defines, with counts from the catalog', () => {
    const html = read('how-grades-work');
    const games = cat.matches.flatMap((m) => m.games ?? []);
    const n = (c) => `${c} ${c === 1 ? 'game' : 'games'}`;
    const list = html.match(/<ul class="gradelist">[\s\S]*?<\/ul>/)?.[0] ?? '';
    const rows = list.split('<li>').slice(1);
    assert.equal(rows.length, Object.keys(GRADE_WORDS).length + 1, 'one row per grade plus not graded');
    Object.entries(GRADE_WORDS).forEach(([l, word], i) => {
      const count = games.filter((g) => bestGrade(g) === l).length;
      has(rows[i], `data-grade="${l}"`);
      has(rows[i], word);
      has(rows[i], l === 'X' ? `>${n(count)}<` : `>Best copy of ${n(count)} now<`);
    });
    has(rows.at(-1), `>${n(games.filter((g) => !bestGrade(g)).length)} now<`);
  });

  await t.test('home is a front door: league menu, featured, timeline, latest', () => {
    const html = read('');
    has(html, `<a href="${BASE}series/fixture-series/">Fixture Series</a>`);
    has(html, 'Featured');
    has(html, 'Fixture blurb');
    has(html, 'Fixture safe blurb');
    has(html, '<h3>2002</h3>');
    has(html, '<h3>2000</h3>');
    assert.ok(html.indexOf('<h3>2002</h3>') < html.indexOf('<h3>2000</h3>'), 'years descend');
    has(html, `class="band" href="${BASE}events/fixture-big-2002/"`);
    has(html, 'Latest additions');
    const section = html.split('id="years-h"')[1].split('</section>')[0];
    const entries = [...section.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    assert.ok(entries.length >= 4);
    for (const a of entries) assert.match(a, /href="[^"]+"/);
  });

  await t.test('home links every event under base', () => {
    const html = read('');
    for (const e of cat.events) has(html, `href="${BASE}events/${e.id}/"`);
  });

  await t.test('series page groups seasons by year, newest first, with tier and completeness', () => {
    const html = read('series/fixture-series');
    has(html, 'Fixture Series');
    for (const e of cat.events.filter((x) => x.series === 'fixture-series')) {
      has(html, `href="${BASE}events/${e.id}/"`);
      has(html, e.name);
    }
    assert.ok(!html.includes('fixture-oneoff'), 'one-off event must not be on the series page');
    const [i2001, i2000] = [html.indexOf('>2001<'), html.indexOf('>2000<')];
    assert.ok(i2001 >= 0 && i2000 >= 0 && i2001 < i2000, 'both years present, newest first');
    has(html, 'Big tier');
    has(html, 'Stub');
    has(html, '0 matches recorded');
  });

  await t.test('events page lists every event (stubs too) with filter controls and completeness', () => {
    const html = read('events');
    for (const e of cat.events) {
      has(html, `href="${BASE}events/${e.id}/"`);
      has(html, `data-tier="${e.tier}" data-kind="${e.kind}" data-year="${e.year}"`);
    }
    for (const id of ['f-kind', 'f-year', 'f-series', 'f-reset']) has(html, `id="${id}"`);
    has(html, 'data-tier="big" aria-pressed="false"');
    for (const w of ['Stub', 'Partial', 'Complete']) has(html, `>${w}<`);
  });

  await t.test('event page links every match, shows per-game best grade and sources', () => {
    for (const e of cat.events) {
      const html = read(`events/${e.id}`);
      for (const s of e.sources) { has(html, s.url); if (s.note) has(html, s.note); }
      for (const u of Object.values(e.field_sources ?? {})) has(html, u);
      for (const m of cat.matches.filter((x) => x.event === e.id)) {
        const row = html.split(`class="row" href="${BASE}matches/${m.event}/${m.id}/"`)[1]?.split('</a>')[0];
        assert.ok(row, `no link for ${m.fullId}`);
        const n = m.games.reduce((k, g) => k + g.copies.length, 0);
        assert.ok(row.includes(n ? `${n} cop${n === 1 ? 'y' : 'ies'}` : 'No copy known'), `${m.fullId} video count`);
      }
    }
  });

  await t.test('match pages show every copy, grade, detail and source', () => {
    for (const m of cat.matches) {
      const html = read(`matches/${m.event}/${m.id}`);
      for (const s of m.sources) { has(html, s.url); if (s.note) has(html, s.note); }
      for (const u of Object.values(m.field_sources ?? {})) has(html, u);
      for (const id of m.players.filter(Boolean)) {
        const pl = playersById.get(id);
        for (const s of pl.sources) { has(html, s.url); if (s.note) has(html, s.note); }
        for (const u of Object.values(pl.field_sources ?? {})) has(html, u);
      }
      const games = html.split('<section class="game"').slice(1);
      assert.equal(games.length, m.games.length);
      m.games.forEach((g, gi) => {
        const want = bestGrade(g) ?? 'none';
        assert.match(games[gi].split('</header>')[0], new RegExp(`data-grade="${want}"`));
        if (g.map) {
          const mp = mapsById.get(g.map);
          for (const s of mp.sources) { has(html, s.url); if (s.note) has(html, s.note); }
          for (const u of Object.values(mp.field_sources ?? {})) has(html, u);
        }
        const copies = games[gi].split('<li class="copy">').slice(1);
        assert.equal(copies.length, g.copies.length, `${m.fullId} g${g.set} copy count`);
        g.copies.forEach((c, ci) => {
          const chunk = copies[ci];
          has(chunk, esc(c.url));
          assert.match(chunk, new RegExp(`data-grade="${c.grade ?? 'none'}"`));
          for (const v of [{ 'fan-upload': 'Fan upload', 'ogn-ai-upscale': 'AI upscale', 'ogn-official': 'Original broadcast', torrent: 'Torrent', other: 'Other copy' }[c.kind] ?? c.kind, c.title, c.uploader, c.resolution, c.grade_note].filter(Boolean)) has(chunk, v);
          if (c.fps != null) has(chunk, `${c.fps} fps`);
          if (c.segment) { has(chunk, c.segment.start); has(chunk, c.segment.end); }
          has(chunk, 'Open on example.com');
          has(chunk, 'rel="noopener noreferrer"');
        });
      });
    }
  });

  await t.test('player page lists games from every event, newest event first, with result and best grade', () => {
    const html = read('players/alpha');
    const groups = [...html.matchAll(/<section class="evgroup" aria-label="([^"]+)"/g)].map((m) => m[1]);
    // Same-year events order by latest match date (zeta 2001-09 > cup 2001-03), not by id.
    // An undated event from a later year (2002) still comes first: year wins over date.
    assert.deepEqual(groups, ['Fixture Future 2002', 'Fixture Zeta 2001','Fixture Cup 2001', 'Fixture League 2000']);
    has(html, `href="${BASE}matches/fixture-cup/semi/#game-`);
    has(html, `href="${BASE}matches/fixture-league/final/#game-`);
    has(html, `href="${BASE}matches/fixture-league/ro8-a-1/#game-`);
    has(html, 'Games (8)');
    const rows = html.split('<li class="grow">').slice(1);
    const rowOf = (href) => rows.find((r) => r.includes(`href="${BASE}${href}/#game-`));
    assert.match(rowOf('matches/fixture-cup/semi'), /<b class="res">Loss<\/b>[\s\S]*data-grade="C"/);
    assert.match(rowOf('matches/fixture-league/ro8-a-1'), /<b class="res win">Win<\/b>[\s\S]*data-grade="A"/);
    assert.match(html, /<b class="res">Loss<\/b>\s*<span class="grade" data-grade="X">Footage lost/);
    assert.ok(!html.includes('Won') && !html.includes('Lost'));
    // Undated row sorts last inside its event; unknown opponent is plain text, not a link.
    const zeta = html.split('<section class="evgroup"')[2];
    assert.ok(zeta.indexOf('2001.09.01') < zeta.indexOf('matches/fixture-zeta/tbd/'), 'undated last');
    const tbd = rowOf('matches/fixture-zeta/tbd');
    has(tbd, 'vs \u2014');
    has(tbd, '<b class="res">\u2014</b>');
    assert.ok(!/vs <a/.test(tbd), 'unknown opponent not linked');
    assert.ok(!/unknown/i.test(tbd), 'no "unknown" printed as data');
    has(html, 'Fixture interview');
    has(html, 'https://example.com/players/alpha');
  });

  await t.test('item page shows kind, date, linked records and every external url', () => {
    const interview = read('items/fixture-interview');
    has(interview, 'Fixture interview');
    has(interview, 'Item // Interview');
    has(interview, `href="${BASE}players/alpha/"`);
    has(interview, `href="${BASE}events/fixture-league/"`);
    has(interview, `href="${BASE}maps/map-one/"`);
    has(interview, 'href="https://example.com/fixture-interview" target="_blank" rel="noopener noreferrer"');
    const note = read('items/fixture-match-note');
    has(note, 'Article · 2000.06.02');
    has(note, `href="${BASE}matches/fixture-cup/semi/"`);
    has(note, 'href="https://example.com/fixture-match-note-mirror"');
    has(note, 'Open on example.com (1)');
    has(note, 'Open on example.com (2)');
    has(interview, 'Open on example.com &#8599;');
  });

  await t.test('an item is listed, linking to its item page, on its player, event, map and match pages', () => {
    const page = (p, id) => { const html = read(p); has(html, `href="${BASE}items/${id}/"`); return html; };
    page('players/alpha', 'fixture-interview');
    page('events/fixture-league', 'fixture-interview');
    page('maps/map-one', 'fixture-interview');
    page('matches/fixture-cup/semi', 'fixture-match-note');
    assert.ok(!read('players/alpha').includes('href="https://example.com/fixture-interview"'), 'rows go to the item page, not out');
    has(read('events/fixture-zeta'), 'No items linked yet');
  });

  await t.test('Find item records point to the item page', () => {
    const { records } = readFind();
    assert.equal(records.find((r) => r.id === 'item:fixture-match-note').url, 'items/fixture-match-note/');
  });

  await t.test('map page lists its games and items; sparse pages say so', () => {
    const two = read('maps/map-two');
    has(two, `href="${BASE}matches/fixture-cup/semi/#game-`);
    has(two, `href="${BASE}matches/fixture-league/final/#game-`);
    has(two, `href="${BASE}players/alpha/"`);
    has(two, 'Games (2)');
    has(two, 'No items linked yet');
    has(read('maps/map-one'), 'Fixture interview');
    has(read('maps/map-three'), 'No games recorded on this map yet.');
    has(read('players/delta'), 'No games recorded for this player yet.');
  });

  await t.test('index pages list everyone; match page links player and map', () => {
    const pl = read('players');
    for (const p of cat.players) has(pl, `href="${BASE}players/${p.id}/"`);
    const mp = read('maps');
    for (const m of cat.maps) has(mp, `href="${BASE}maps/${m.id}/"`);
    const html = read('matches/fixture-league/final');
    has(html, `href="${BASE}players/alpha/"`);
    has(html, `href="${BASE}maps/map-one/"`);
    has(read('matches/fixture-league/ro8-a-2'), 'Map: \u2014');
  });

  await t.test('lost game shows X and lost text', () => {
    const html = read('matches/fixture-league/final');
    has(html, 'Footage lost');
    assert.match(html, /data-grade="X"/);
  });

  await t.test('game with no copy and null fields says so plainly', () => {
    const html = read('matches/fixture-league/ro8-a-2');
    has(html, 'No copy known yet');
    has(html, 'Date: \u2014');
    has(html, 'Map: \u2014');
    has(html, 'Winner: \u2014');
    has(html, 'Result: \u2014');
  });

  await t.test('races are only shown when known', () => {
    const html = read('matches/fixture-league/final');
    has(html, 'Terran');
    has(html, 'Zerg');
    has(html, 'Race not recorded');
    has(html, 'https://example.com/players/alpha-hangul');
    has(html, '알파');
  });
});

test('score that is not N-N is shown raw; build fails on bad catalog', () => {
  const dir = copyFixture();
  const file = path.join(dir, 'matches/fixture-league/final.yaml');
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, original.replace('score: "1-2"', 'score: "walkover"'));
  build(dir);
  has(read('matches/fixture-league/final'), 'walkover');

  fs.writeFileSync(file, original.replace('https://example.com/video/fan-final', 'javascript:alert(1)'));
  assert.throws(() => build(dir));
});

test('featured match card reads "<p1> vs <p2> · <event name>"', () => {
  const dir = copyFixture();
  fs.writeFileSync(path.join(dir, 'featured.yaml'), 'featured:\n  - ref: match:fixture-league/final\n');
  build(dir);
  has(read(''), 'Alpha vs Charlie · Fixture League 2000');
});

test('sparse home: featured hidden, undated item under "Undated" last, help panel shown', () => {
  const dir = copyFixture();
  fs.writeFileSync(path.join(dir, 'featured.yaml'), 'featured: []\n');
  fs.writeFileSync(path.join(dir, 'items/undated.yaml'), [
    'id: undated', 'kind: article', 'title: Undated piece', 'date: null', 'language: null',
    'urls: [https://example.com/undated]', 'links:', '  about: [player:alpha]',
    'sources: [{url: "https://example.com/undated"}]', ''].join('\n'));
  build(dir);
  const html = read('');
  assert.ok(!html.includes('id="featured-h"'), 'featured section hidden');
  has(html, '<h3>Undated</h3>');
  assert.ok(html.indexOf('<h3>2000</h3>') < html.indexOf('<h3>Undated</h3>'), 'undated last');
  has(html, `href="${BASE}items/undated/"`);
  has(html, 'Help build the archive');
  has(html, `href="${BASE}help-wanted/"`);
});

test('build succeeds with an explicit empty catalog dir', () => {
  build(tmp('bw-empty-'));
  has(read(''), 'No events');
});

test('head tags never contain results (titles, meta, OG)', () => {
  build(FIXTURE);
  const itemTitles = new Map(cat.items.map((i) => [`items/${i.id}`, i.title]));
  const pages = ['', 'find', 'help-wanted', ...cat.events.map((e) => `events/${e.id}`), ...cat.matches.map((m) => `matches/${m.event}/${m.id}`), ...cat.players.map((p) => `players/${p.id}`), ...cat.maps.map((m) => `maps/${m.id}`), ...cat.series.map((s) => `series/${s.id}`), ...itemTitles.keys()];
  const tagRe = /<title>([^<]*)<\/title>|<meta (?:name|property)="(?:description|og:[a-z:]*|twitter:[a-z:]*)" content="([^"]*)"/g;
  const scoreRe = /(?<!parts? )(?<![\d.:\/-])\d{1,2}\s*[-–—]\s*\d{1,2}(?![\d:\/-])(?!\.\d)/;
  const wordRe = /\b(won|wins?|winners?|winning|beat|beats|lost|loss|loses|defeat\w*|champion\w*|victor\w*)\b/i;
  for (const p of pages) {
    const head = read(p).split('</head>')[0];
    const tags = [...head.matchAll(tagRe)].map((t) => t[1] ?? t[2]).join('\n');
    assert.ok(tags.length > 0, `no head tags on ${p}`);
    // An item's own title is catalog text ("Part 1-2 of an interview"), not a result: exempt it from the score check only.
    const scoreText = itemTitles.has(p) ? tags.replaceAll(esc(itemTitles.get(p)), '') : tags;
    assert.doesNotMatch(tags, wordRe, `result words in head of ${p}`);
    assert.doesNotMatch(scoreText, scoreRe, `score-like text in head of ${p}`);
    for (const f of cat.featured) if (f.blurb) assert.ok(!tags.includes(f.blurb), `blurb in head of ${p}`);
  }
});

test('empty catalog: /events/ shows the empty state and no filter form', () => {
  build(tmp('bw-empty-'));
  const html = read('events');
  has(html, 'No events in the archive yet');
  assert.ok(!html.includes('id="f-kind"'), 'no filters when there are no events');
});

test('real catalog: Find page, race matrix and embedded player', async (t) => {
  const real = loadCatalog('catalog');
  const games = real.matches.flatMap((m) => m.games);
  build('catalog');

  await t.test('Find page shell is linked from the header and points at the prebuilt list', () => {
    const html = read('find');
    has(html, `data-manifest="${BASE}find/manifest.json"`);
    has(html, 'id="q"');
    has(read(''), `href="${BASE}find/"`);
  });

  await t.test('Find shards list every game, matchups sum to games with known races', () => {
    const { records, labels, manifest } = readFind();
    assert.deepEqual(manifest.shards.map((x) => x.count).reduce((a, b) => a + b), records.length);
    const gameRecs = records.filter((r) => r.kind === 'game');
    assert.equal(gameRecs.length, games.length);
    assert.equal(games.length, 64);
    const known = games.filter((g) => g.races?.every((r) => ['T', 'P', 'Z'].includes(r))).length;
    assert.equal(gameRecs.filter((r) => r.matchup).length, known);
    assert.equal(new Set(gameRecs.map((r) => r.matchup).filter(Boolean)).size, 6);
    assert.equal(labels.league.osl, 'OnGameNet StarLeague');
  });

  await t.test('match page embeds a youtube-nocookie player', () => {
    has(read('matches/2001-sky-osl/final'), 'https://www.youtube-nocookie.com/embed/MRsg5nqqmLU');
    has(read('matches/2001-sky-osl/final'), 'Open on YouTube');
  });
});

test('help-wanted: index counts gaps and links each event; event pages list each record once with a prefilled form link', async (t) => {
  const dir = copyFixture();
  const edit = (f, from, to) => { const p = `${dir}/${f}`; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(from, to)); };
  edit('events/fixture-league.yaml', 'completeness: complete', 'completeness: partial');
  edit('matches/fixture-league/ro8-a-1.yaml', 'completeness: complete', 'completeness: stub');
  edit('events/fixture-cup.yaml', 'completeness: partial', 'completeness: complete'); // one game with a grade C copy, as many games as expected: no gaps
  build(dir);
  const index = read('help-wanted');
  const unesc = (s) => s.replace(/&#38;|&amp;/g, '&');
  const eventDirs = fs.readdirSync(`${outDir}/help-wanted`).filter((d) => fs.existsSync(`${outDir}/help-wanted/${d}/index.html`));
  const rows = eventDirs.flatMap((d) => (read(`help-wanted/${d}`).match(/<li class="helprow"[\s\S]*?<\/li>/g) ?? []).map((r) => ({
    record: r.match(/data-record="([^"]+)"/)[1],
    href: r.match(/class="row" href="([^"]+)"/)[1],
    forms: [...r.matchAll(/class="helpbtn" href="([^"]+)"/g)].map((m) => new URL(unesc(m[1]))),
  })));

  await t.test('counts at top are pinned; every record is listed once', () => {
    const counts = { event: 7, match: 1, nocopy: 5, nofields: 3, games: 7 }; // nocopy includes a match whose only copy is grade D; games = events with no matches, or unfinished with matches (#40) // + home and series fixture events
    for (const [k, n] of Object.entries(counts)) has(index, `data-gap="${k}" data-count="${n}"`);
    assert.equal(rows.length, 6); // matches only; the event's own gap is a note under its heading
    assert.equal(new Set(rows.map((r) => r.record)).size, rows.length);
    assert.ok(read('help-wanted/fixture-league').includes('data-own-gap'));
  });

  await t.test('index links events with gaps to their help page; an event with no gaps gets the Complete chip and no help page', () => {
    for (const d of eventDirs) has(index, `href="${BASE}help-wanted/${d}/"`);
    const clean = cat.events.filter((e) => !eventDirs.includes(e.id));
    assert.ok(clean.length > 0, 'fixture has a gap-free event');
    assert.equal((index.match(/class="done"/g) ?? []).length, clean.length);
    for (const e of clean) assert.ok(!index.includes(`href="${BASE}help-wanted/${e.id}/"`));
  });

  await t.test('each row links to its own record and prefills the form', () => {
    const byKey = (rec, tmpl) => rows.find((r) => r.record === rec)?.forms.find((f) => f.searchParams.get('template') === tmpl);
    const ownNote = read('help-wanted/fixture-league').match(/<p class="note" data-own-gap[\s\S]*?<\/p>/)[0];
    const ownInfo = new URL(unesc(ownNote.match(/class="helpbtn" href="([^"]+)"/)[1]));
    assert.equal(ownInfo.searchParams.get('template'), 'submit-fix.yml');
    assert.equal(ownInfo.searchParams.get('record'), 'event:fixture-league');
    assert.equal(rows.find((r) => r.record === 'fixture-league/ro8-a-1').href, `${BASE}matches/fixture-league/ro8-a-1/`);
    const own = rows.find((r) => r.record === 'fixture-league/ro8-a-2');
    assert.equal(own.href, `${BASE}matches/fixture-league/ro8-a-2/`);
    assert.equal(own.forms.length, 2); // add a copy + fill missing fields
    const copy = byKey('fixture-league/ro8-a-2', 'submit-copy.yml');
    assert.equal(copy.searchParams.get('event_id'), 'fixture-league');
    assert.equal(copy.searchParams.get('match_id'), 'ro8-a-2');
    assert.equal(copy.searchParams.get('title'), '[fixture-league/ro8-a-2] ');
    const info = byKey('fixture-league/ro8-a-2', 'submit-fix.yml');
    assert.equal(info.searchParams.get('record'), 'match:fixture-league/ro8-a-2');
    assert.equal(info.searchParams.get('title'), '[fixture-league/ro8-a-2] ');
    for (const r of rows) for (const f of r.forms) assert.equal(f.origin + f.pathname, 'https://github.com/thomas-tahk/broodwar-archive/issues/new');
  });
});

test('"What\'s missing" panel: stub event and no-copy match get prefilled links; complete event gets none', async (t) => {
  build(FIXTURE);
  const links = (html) => [...html.matchAll(/<a class="helpbtn" href="([^"]+)"[^>]*>([^<]+)<\/a>/g)]
    .map((m) => ({ url: new URL(m[1].replace(/&amp;/g, '&')), label: m[2] }));

  await t.test('stub event shows the panel with a typed record link', () => {
    const html = read('events/fixture-big-2002');
    has(html, "What's missing");
    const [help] = links(html);
    assert.equal(help.label, 'Help fill this');
    assert.equal(help.url.searchParams.get('template'), 'submit-fix.yml');
    assert.equal(help.url.searchParams.get('record'), 'event:fixture-big-2002');
    assert.equal(help.url.searchParams.get('title'), '[fixture-big-2002] ');
  });

  await t.test('complete event whose games add up shows no panel; a contradiction still surfaces', () => {
    const lg = read('events/fixture-league');
    assert.deepEqual(links(lg).map((l) => l.url.searchParams.get('template')), ['submit-match.yml']); // marked complete, but 6 expected vs 5 catalogued
    const dir = copyFixture();
    const ev = `${dir}/events/fixture-league.yaml`;
    fs.writeFileSync(ev, fs.readFileSync(ev, 'utf8').replace('expected_games: 6', 'expected_games: 5'));
    build(dir);
    assert.ok(!read('events/fixture-league').includes('class="missing"'));
    build(FIXTURE);
  });

  await t.test('match with a copy-less game links the copy form with separate ids and game number', () => {
    const html = read('matches/fixture-league/ro8-a-2');
    const copy = links(html).find((l) => l.url.searchParams.get('template') === 'submit-copy.yml');
    assert.ok(copy, 'copy link present');
    assert.equal(copy.url.searchParams.get('event_id'), 'fixture-league');
    assert.equal(copy.url.searchParams.get('match_id'), 'ro8-a-2');
    assert.ok(copy.url.searchParams.get('game_number'));
    const fix = links(html).find((l) => l.url.searchParams.get('template') === 'submit-fix.yml');
    assert.equal(fix?.url.searchParams.get('record'), 'match:fixture-league/ro8-a-2');
  });

  await t.test('complete match whose games all have copies shows no panel', () => {
    assert.ok(!read('matches/fixture-league/ro8-a-1').includes('class="missing"'));
  });
});

test('help-wanted: deleting a match from a complete event (fewer games than expected) leaves no Complete chip', async (t) => {
  const dir = copyFixture();
  fs.rmSync(`${dir}/matches/fixture-league/ro8-a-2.yaml`);
  build(dir);
  const index = read('help-wanted');
  const row = index.match(/<li data-event="fixture-league"[^>]*>[\s\S]*?<\/li>/)[0];
  await t.test('league row links to its help page and has no Complete chip', () => {
    assert.ok(row.includes(`href="${BASE}help-wanted/fixture-league/"`));
    assert.ok(!row.includes('class="done"'));
  });
  await t.test('the help page notes the games not catalogued and offers the add-a-match form', () => {
    const page = read('help-wanted/fixture-league');
    has(page, 'not catalogued');
    has(page, 'Add a missing match');
  });
});

test('help-wanted: no Complete chip for an event whose only copies are grade D, or that has no matches', async (t) => {
  const dir = copyFixture();
  const edit = (f, from, to) => { const p = `${dir}/${f}`; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(from, to)); };
  edit('events/fixture-cup.yaml', 'completeness: partial', 'completeness: complete');
  edit('events/fixture-big-2001.yaml', 'completeness: stub', 'completeness: complete'); // zero matches
  edit('matches/fixture-cup/semi.yaml', 'grade: C', 'grade: D');
  edit('matches/fixture-cup/semi.yaml', 'players: [alpha, bravo]', 'players: [bravo, alpha]'); // winner listed first
  edit('matches/fixture-cup/semi.yaml', 'score: "0-1"', 'score: "1-0"');
  build(dir);
  const index = read('help-wanted');
  const chipOf = (id) => /class="done"/.test(index.match(new RegExp(`<li data-event="${id}"[^>]*>[\\s\\S]*?</li>`))[0]);
  await t.test('grade D only: gap, no chip', () => assert.equal(chipOf('fixture-cup'), false));
  await t.test('zero matches catalogued: gap, no chip', () => assert.equal(chipOf('fixture-big-2001'), false));
  await t.test('zero-match event help page says nothing is catalogued yet', () => has(read('help-wanted/fixture-big-2001'), 'No matches catalogued yet.'));
  await t.test('help row lists sides alphabetically, not winner first', () => {
    const page = read('help-wanted/fixture-cup');
    has(page, 'Alpha vs Bravo');
    assert.ok(!page.includes('Bravo vs Alpha'), 'winner-first order leaked');
  });
});
