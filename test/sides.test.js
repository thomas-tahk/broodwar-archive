import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sideIndexes } from '../tools/catalog/sides.js';

const tmpDirs = [];
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); tmpDirs.push(d); return d; };
after(() => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }); });

test('side order is by name, case-insensitive, whatever the catalog order', () => {
  const names = { a: 'zed', b: 'Alpha', c: 'bravo', d: null };
  const nameOf = (id) => names[id] ?? null;
  assert.deepEqual(sideIndexes(['a', 'b'], nameOf), [1, 0]);
  assert.deepEqual(sideIndexes(['b', 'a'], nameOf), [0, 1]);
  assert.deepEqual(sideIndexes(['c', 'b'], nameOf), [1, 0]);
  assert.deepEqual(sideIndexes(['d', 'b'], nameOf), [1, 0], 'unknown sorts as "unknown"');
});

test('a match whose YAML lists the winner first reads A-first with score, races and Result following the right player', () => {
  const cat = tmp('bw-sides-cat-');
  fs.cpSync('test/fixtures/catalog', cat, { recursive: true });
  const file = `${cat}/matches/fixture-cup/semi.yaml`;
  // Catalog order: bravo (Protoss) first and winning 2-1. Display order must be Alpha (Terran) 1-2 Bravo (Protoss).
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
    .replace('players: [alpha, bravo]', 'players: [bravo, alpha]').replace('score: "0-1"', 'score: "2-1"').replace('races: [T, P]', 'races: [P, T]'));
  const out = tmp('bw-sides-out-');
  execSync(`npm run build -- --outDir ${out}`, { env: { ...process.env, CATALOG_DIR: cat }, stdio: 'pipe' });
  const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const page = fs.readFileSync(`${out}/matches/fixture-cup/semi/index.html`, 'utf8');
  assert.match(page, /<title>Alpha vs Bravo ·/);
  assert.match(page, /og:title" content="Alpha vs Bravo ·/);
  const hero = text(page.slice(page.indexOf('class="hero"'), page.indexOf('</section>', page.indexOf('class="hero"'))));
  assert.match(hero, /Alpha.*Terran.*Score 1–2.*Bravo.*Protoss/, hero);
  assert.match(text(page), /T Terran v P Protoss/, 'video facade races follow the names');
  assert.match(text(page), /Result: Bravo won \(2-1\)/);
  const event = text(fs.readFileSync(`${out}/events/fixture-cup/index.html`, 'utf8'));
  assert.match(event, /T Terran Alpha 1–2 vs Bravo P Protoss/, 'row score and races follow the names');
});
