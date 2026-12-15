// Usage: node tools/crawl-links.mjs <dist> <origin> <base>
// Exits 1 on any broken internal link or any canonical/og/sitemap URL outside <origin><base>.
import fs from 'node:fs';
import path from 'node:path';

export function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [];
  });
}

function targetExists(dist, relPath) {
  const full = path.join(dist, decodeURIComponent(relPath));
  if (!full.startsWith(dist)) return false;
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return true;
  return fs.existsSync(path.join(full, 'index.html'));
}

// canonical and og:url/og:image URLs, attributes in any order
function metaUrls(html) {
  const urls = [];
  for (const [tag] of html.matchAll(/<(?:link|meta)\b[^>]*>/g)) {
    const attr = (name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    if (attr('rel') === 'canonical' && attr('href')) urls.push(attr('href'));
    if (/^og:(url|image)$/.test(attr('property') ?? '') && attr('content')) urls.push(attr('content'));
  }
  return urls;
}

function canonicalOf(html) {
  for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
    if (tag.match(/\brel="([^"]*)"/)?.[1] === 'canonical') return tag.match(/\bhref="([^"]*)"/)?.[1];
  }
}

function ownUrl(relFile, root) {
  const rel = relFile.split(path.sep).join('/');
  return root + (rel === 'index.html' ? '' : rel.replace(/(^|\/)index\.html$/, '$1'));
}

function checkPage(file, dist, root, base) {
  const problems = [];
  const html = fs.readFileSync(file, 'utf8');
  const pageUrl = new URL(path.relative(dist, file).split(path.sep).join('/'), root);
  const meta = metaUrls(html);
  for (const u of meta) {
    if (!u.startsWith(root)) problems.push(`${file}: canonical/og URL not under ${root}: ${u}`);
  }
  const canonical = canonicalOf(html);
  const own = ownUrl(path.relative(dist, file), root);
  if (canonical?.startsWith(root) && canonical !== own) problems.push(`${file}: canonical is not the page's own URL ${own}: ${canonical}`);
  for (const [, raw] of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    if (/^(?:mailto:|tel:|data:|javascript:|#)/.test(raw)) continue;
    const url = new URL(raw, pageUrl);
    if (url.origin !== new URL(root).origin) continue;
    if (!url.pathname.startsWith(base)) problems.push(`${file}: outside base: ${raw}`);
    else if (!targetExists(dist, url.pathname.slice(base.length))) problems.push(`${file}: broken: ${raw}`);
  }
  return { problems, checked: meta.length };
}

function checkSitemaps(dist, root) {
  const problems = [];
  let checked = 0;
  for (const f of fs.readdirSync(dist).filter((n) => /^sitemap.*\.xml$/.test(n))) {
    for (const m of fs.readFileSync(path.join(dist, f), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) {
      checked++;
      if (!m[1].startsWith(root)) problems.push(`${f}: sitemap URL not under ${root}: ${m[1]}`);
    }
  }
  return { problems, checked };
}

export function crawl(distDir, origin, base) {
  const dist = path.resolve(distDir);
  const root = origin + base;
  const files = htmlFiles(dist);
  const results = [...files.map((f) => checkPage(f, dist, root, base)), checkSitemaps(dist, root)];
  return {
    pages: files.length,
    originUrlsChecked: results.reduce((n, r) => n + r.checked, 0),
    problems: results.flatMap((r) => r.problems),
  };
}

// Page files reachable from home (<root>/index.html) by following only plain internal links.
export function reachableFrom(distDir, origin, base) {
  const dist = path.resolve(distDir);
  const root = origin + base;
  const fileFor = (rel) => {
    const full = path.join(dist, decodeURIComponent(rel));
    if (!full.startsWith(dist)) return null;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
    const idx = path.join(full, 'index.html');
    return fs.existsSync(idx) ? idx : null;
  };
  const start = fileFor('');
  const seen = new Set(start ? [start] : []);
  const queue = [...seen];
  while (queue.length) {
    const file = queue.pop();
    if (!file.endsWith('.html')) continue;
    const pageUrl = new URL(path.relative(dist, file).split(path.sep).join('/'), root);
    for (const [, raw] of fs.readFileSync(file, 'utf8').matchAll(/\bhref="([^"#]*)[^"]*"/g)) {
      if (/^(?:mailto:|tel:|data:|javascript:)/.test(raw) || raw === '') continue;
      const url = new URL(raw, pageUrl);
      if (url.origin !== new URL(root).origin || !url.pathname.startsWith(base)) continue;
      const target = fileFor(url.pathname.slice(base.length));
      if (target && !seen.has(target)) { seen.add(target); queue.push(target); }
    }
  }
  return seen;
}

/** Match pages in a build: <dist>/matches/<event>/<match>/index.html. */
export function matchPages(distDir) {
  const dist = path.resolve(distDir);
  return htmlFiles(path.join(dist, 'matches')).filter((f) => path.relative(dist, f).split(path.sep).length === 4);
}

/** { total, reached, missing: [files] } for match pages reachable from home by plain links. */
export function matchReach(distDir, origin, base) {
  const seen = reachableFrom(distDir, origin, base);
  const all = matchPages(distDir);
  return { total: all.length, reached: all.filter((f) => seen.has(f)).length, missing: all.filter((f) => !seen.has(f)) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dist, origin, base] = process.argv.slice(2);
  if (!dist || !origin || !base) { console.error('usage: crawl-links.mjs <dist> <origin> <base>'); process.exit(2); }
  const { pages, originUrlsChecked, problems } = crawl(dist, origin, base);
  console.log(`crawled ${pages} pages, ${originUrlsChecked} canonical/og/sitemap URLs checked, ${problems.length} problems`);
  for (const p of problems.slice(0, 50)) console.log(p);
  const reach = matchReach(dist, origin, base);
  console.log(`match pages reached from home: ${reach.reached} of ${reach.total}`);
  for (const f of reach.missing.slice(0, 20)) console.log(`not reachable from home: ${f}`);
  process.exit(problems.length || reach.missing.length ? 1 : 0);
}
