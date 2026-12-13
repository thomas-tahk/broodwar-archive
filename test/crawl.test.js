import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crawl, htmlFiles } from '../tools/crawl-links.mjs';

const ORIGIN = 'https://example.test';
const NOINDEX = '<meta name="robots" content="noindex"';

function build(base) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-crawl-'));
  execSync(`npm run build -- --outDir ${out}`, {
    stdio: 'pipe',
    env: { ...process.env, SITE_BASE: base, SITE_ORIGIN: ORIGIN },
  });
  return out;
}

for (const [base, preview] of [['/', false], ['/broodwar-archive/', false], ['/broodwar-archive/some-branch/', true]]) {
  test(`build at ${base}: 0 broken links, noindex only on previews`, () => {
    const out = build(base);
    try {
      const { pages, problems } = crawl(out, ORIGIN, base);
      assert.ok(pages > 50);
      assert.deepEqual(problems, []);
      for (const f of htmlFiles(out)) {
        assert.equal(fs.readFileSync(f, 'utf8').includes(NOINDEX), preview, f);
      }
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });
}

test('crawler flags a broken link, an out-of-base link and a foreign canonical', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-crawl-fake-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'),
      '<link rel="canonical" href="https://other.test/x/"><a href="/x/missing/">a</a><a href="/elsewhere/">b</a><a href="/x/ok/">c</a>');
    fs.mkdirSync(path.join(dir, 'ok'));
    fs.writeFileSync(path.join(dir, 'ok', 'index.html'), '');
    assert.equal(crawl(dir, ORIGIN, '/x/').problems.length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
