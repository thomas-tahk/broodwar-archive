import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { htmlFiles } from '../tools/crawl-links.mjs';
import { loadCatalog } from '../tools/catalog/load.js';

const { serve } = createRequire(import.meta.url)('./e2e/serve.cjs');

const ORIGIN = 'https://example.test';
const BASE = '/archive/';
let out;
let server;
let port;

const tag = (html, re) => html.match(re)?.[1];
const meta = (html, key) => tag(html, new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`));
const unescape = (s) => s.replaceAll('&#34;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

before(async () => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-share-'));
  execSync(`npm run build -- --outDir ${out}`, { stdio: 'pipe', env: { ...process.env, SITE_BASE: BASE, SITE_ORIGIN: ORIGIN, SITE_NOINDEX: '' } });
  server = await serve({ dir: out, base: BASE, port: 0 });
  port = server.address().port;
});

after(() => {
  server?.close();
  fs.rmSync(out, { recursive: true, force: true });
});

const headTexts = (html) => ['description', 'og:title', 'og:description', 'twitter:title', 'twitter:description'].map((k) => meta(html, k)).concat(tag(html, /<title>([^<]*)<\/title>/)).map(unescape);

test('every built page has title, description, OG and Twitter tags; canonical + og:url except the noindex 404', () => {
  const files = htmlFiles(out);
  assert.ok(files.length > 50);
  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const rel = path.relative(out, f);
    assert.ok(tag(html, /<title>([^<]*)<\/title>/), `${rel}: title`);
    for (const k of ['description', 'og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
      assert.ok(meta(html, k), `${rel}: ${k}`);
    }
    assert.ok(meta(html, 'og:image').startsWith(`${ORIGIN}${BASE}`), `${rel}: og:image absolute under origin+base`);
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');
    const canonical = tag(html, /<link rel="canonical" href="([^"]+)"/);
    if (rel === '404.html') {
      assert.ok(!canonical && !meta(html, 'og:url'), '404: no canonical/og:url');
      assert.equal(meta(html, 'robots'), 'noindex', '404: noindex');
      continue;
    }
    const own = rel === 'index.html' ? '' : rel.replace(/(^|\/)index\.html$/, '$1');
    assert.equal(canonical, ORIGIN + BASE + own, `${rel}: canonical is the page's own URL`);
    assert.equal(meta(html, 'og:url'), canonical, `${rel}: og:url = canonical`);
  }
});

test('no match page leaks its score or "won by" text into title, description, og or twitter tags', () => {
  const { matches } = loadCatalog(path.resolve('catalog'));
  assert.ok(matches.length > 0);
  for (const m of matches) {
    const html = fs.readFileSync(path.join(out, 'matches', m.event, m.id, 'index.html'), 'utf8');
    const forbidden = [m.score, m.score?.replace('-', '–'), 'won by', 'winner'].filter(Boolean);
    for (const text of headTexts(html)) {
      for (const bad of forbidden) assert.ok(!text.toLowerCase().includes(bad.toLowerCase()), `${m.id}: "${bad}" in "${text}"`);
    }
  }
});

test('page descriptions are not all the same site-wide text', () => {
  const descs = new Set(htmlFiles(out).map((f) => meta(fs.readFileSync(f, 'utf8'), 'description')));
  assert.ok(descs.size >= 8, `only ${descs.size} distinct descriptions`);
});

test('og image is a 1200x630 PNG and the favicon set exists', () => {
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const file = path.join(out, new URL(meta(html, 'og:image')).pathname.slice(BASE.length));
  const png = fs.readFileSync(file);
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  for (const f of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) assert.ok(fs.existsSync(path.join(out, f)), f);
  for (const rel of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) assert.ok(html.includes(`${BASE}${rel}`), `${rel} linked`);
});

test('sitemap lists pages under origin+base but not the 404; robots.txt allows and points at it', () => {
  const index = fs.readFileSync(path.join(out, 'sitemap-index.xml'), 'utf8');
  assert.ok(index.includes(`${ORIGIN}${BASE}sitemap-0.xml`));
  const locs = [...fs.readFileSync(path.join(out, 'sitemap-0.xml'), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 50);
  assert.ok(locs.every((u) => u.startsWith(ORIGIN + BASE)));
  assert.ok(!locs.some((u) => u.includes('404')));
  const robots = fs.readFileSync(path.join(out, 'robots.txt'), 'utf8');
  assert.match(robots, /^Allow: \//m);
  assert.ok(robots.includes(`Sitemap: ${ORIGIN}${BASE}sitemap-index.xml`));
});

test('/nope/ through the local server renders the designed 404 page with status 404', async () => {
  const res = await fetch(`http://localhost:${port}${BASE}nope/`);
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.match(html, /<h1>Game not found<\/h1>/);
  assert.ok(fs.existsSync(path.join(out, '404.html')));
});

test('a noindex build has a disallow-all robots.txt, no sitemap, and noindex on every page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-share-noindex-'));
  try {
    execSync(`npm run build -- --outDir ${dir}`, { stdio: 'pipe', env: { ...process.env, SITE_BASE: BASE, SITE_ORIGIN: ORIGIN, SITE_NOINDEX: '1' } });
    assert.equal(fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
    assert.ok(!fs.existsSync(path.join(dir, 'sitemap-index.xml')));
    for (const f of htmlFiles(dir)) assert.ok(fs.readFileSync(f, 'utf8').includes('<meta name="robots" content="noindex"'), f);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
