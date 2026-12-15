import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crawl, htmlFiles, matchReach } from '../tools/crawl-links.mjs';

const ORIGIN = 'https://example.test';
const NOINDEX = '<meta name="robots" content="noindex"';

function build(base, noindex) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-crawl-'));
  execSync(`npm run build -- --outDir ${out}`, {
    stdio: 'pipe',
    env: { ...process.env, SITE_BASE: base, SITE_ORIGIN: ORIGIN, SITE_NOINDEX: noindex ? '1' : '' },
  });
  return out;
}

for (const [base, noindex] of [['/', false], ['/broodwar-archive/', false], ['/broodwar-archive/some-branch/', true]]) {
  test(`build at ${base} (noindex=${noindex}): 0 broken links, robots meta only with SITE_NOINDEX=1`, () => {
    const out = build(base, noindex);
    try {
      const { pages, problems, originUrlsChecked } = crawl(out, ORIGIN, base);
      assert.ok(pages > 50);
      assert.deepEqual(problems, []);
      // canonical + og:url + og:image on every page, plus sitemap entries, all held to the configured origin+base
      assert.ok(originUrlsChecked > pages * 3 - 10, `only ${originUrlsChecked} canonical/og/sitemap URLs checked`);
      for (const f of htmlFiles(out)) {
        if (!noindex && path.basename(f) === '404.html') continue; // the 404 page is always noindex
        assert.equal(fs.readFileSync(f, 'utf8').includes(NOINDEX), noindex, f);
      }
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });
}

test('a preview path without SITE_NOINDEX is not noindexed', () => {
  const out = build('/broodwar-archive/some-branch/', false);
  try {
    assert.ok(!fs.readFileSync(path.join(out, 'index.html'), 'utf8').includes(NOINDEX));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('crawler flags a broken link, an out-of-base link and a foreign canonical (any attribute order)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-crawl-fake-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'),
      '<link href="https://other.test/x/" rel="canonical"><a href="/x/missing/">a</a><a href="/elsewhere/">b</a><a href="/x/ok/">c</a>');
    fs.mkdirSync(path.join(dir, 'ok'));
    fs.writeFileSync(path.join(dir, 'ok', 'index.html'), '');
    const r = crawl(dir, ORIGIN, '/x/');
    assert.equal(r.problems.length, 3);
    assert.equal(r.originUrlsChecked, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('crawler flags an in-base canonical that is another page, not its own URL', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-crawl-own-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), '');
    fs.mkdirSync(path.join(dir, 'ok'));
    fs.writeFileSync(path.join(dir, 'ok', 'index.html'), `<link rel="canonical" href="${ORIGIN}/x/">`);
    const r = crawl(dir, ORIGIN, '/x/');
    assert.equal(r.problems.length, 1, r.problems.join("\n"));
    assert.match(r.problems[0], /own URL .*\/x\/ok\//);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const countYaml = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .reduce((n, e) => n + (e.isDirectory() ? countYaml(path.join(dir, e.name)) : e.name.endsWith('.yaml') ? 1 : 0), 0);

test('a crawl from home reaches every match page by plain links (count == match YAMLs)', () => {
  const out = build('/broodwar-archive/', false);
  try {
    const reach = matchReach(out, ORIGIN, '/broodwar-archive/');
    assert.equal(reach.total, countYaml('catalog/matches'));
    assert.equal(reach.reached, reach.total, `unreached: ${reach.missing.join(', ')}`);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('matchReach reports a match page nothing links to', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-reach-'));
  try {
    for (const p of ['matches/e/linked', 'matches/e/orphan']) {
      fs.mkdirSync(path.join(dir, p), { recursive: true });
      fs.writeFileSync(path.join(dir, p, 'index.html'), '');
    }
    fs.writeFileSync(path.join(dir, 'index.html'), '<a href="/x/matches/e/linked/?a=1#b">m</a>');
    const r = matchReach(dir, ORIGIN, '/x/');
    assert.deepEqual([r.total, r.reached], [2, 1]);
    assert.ok(r.missing[0].endsWith(path.join('orphan', 'index.html')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
