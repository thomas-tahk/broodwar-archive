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

function pageUrls(html) {
  const links = [...html.matchAll(/\b(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
  const meta = [...html.matchAll(/<(?:link[^>]*rel="canonical"[^>]*href|meta[^>]*property="og:(?:url|image)"[^>]*content)="([^"]*)"/g)].map((m) => m[1]);
  return { links, meta };
}

function checkPage(file, dist, root, base) {
  const problems = [];
  const pageUrl = new URL(path.relative(dist, file).split(path.sep).join('/'), root);
  const { links, meta } = pageUrls(fs.readFileSync(file, 'utf8'));
  for (const u of meta) {
    if (!u.startsWith(root)) problems.push(`${file}: canonical/og URL not under ${root}: ${u}`);
  }
  for (const raw of links) {
    if (/^(?:mailto:|tel:|data:|javascript:|#)/.test(raw)) continue;
    const url = new URL(raw, pageUrl);
    if (url.origin !== new URL(root).origin) continue;
    if (!url.pathname.startsWith(base)) problems.push(`${file}: outside base: ${raw}`);
    else if (!targetExists(dist, url.pathname.slice(base.length))) problems.push(`${file}: broken: ${raw}`);
  }
  return problems;
}

function checkSitemaps(dist, root) {
  const problems = [];
  for (const f of fs.readdirSync(dist).filter((n) => /^sitemap.*\.xml$/.test(n))) {
    for (const m of fs.readFileSync(path.join(dist, f), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) {
      if (!m[1].startsWith(root)) problems.push(`${f}: sitemap URL not under ${root}: ${m[1]}`);
    }
  }
  return problems;
}

export function crawl(distDir, origin, base) {
  const dist = path.resolve(distDir);
  const root = origin + base;
  const files = htmlFiles(dist);
  const problems = [...files.flatMap((f) => checkPage(f, dist, root, base)), ...checkSitemaps(dist, root)];
  return { pages: files.length, problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dist, origin, base] = process.argv.slice(2);
  if (!dist || !origin || !base) { console.error('usage: crawl-links.mjs <dist> <origin> <base>'); process.exit(2); }
  const { pages, problems } = crawl(dist, origin, base);
  console.log(`crawled ${pages} pages, ${problems.length} problems`);
  for (const p of problems.slice(0, 50)) console.log(p);
  process.exit(problems.length ? 1 : 0);
}
