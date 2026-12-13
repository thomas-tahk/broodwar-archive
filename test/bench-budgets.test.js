import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBudgets } from '../tools/bench/budgets.js';

const limits = { maxHtmlBytes: 500, maxFindGzipBytes: 1000, maxFileCount: 10, maxBuildSeconds: 60 };
const ok = { htmlPages: [{ path: '/a/index.html', bytes: 500 }], findGzipBytes: 1000, fileCount: 10, buildSeconds: 60 };

test('exactly at every limit is not a breach', () => {
  assert.deepEqual(checkBudgets(ok, limits), []);
});

test('a just-over-limit page does not print identical sizes on both sides', () => {
  const [b] = checkBudgets({ ...ok, htmlPages: [{ path: '/x', bytes: 501 }] }, limits);
  const [got, max] = b.split(': ')[1].split(' > ');
  assert.notEqual(got, max);
});

test('every breached budget is listed, naming the offending page', () => {
  const m = { htmlPages: [{ path: '/big/index.html', bytes: 501 }, { path: '/small/index.html', bytes: 1 }, { path: '/big2/index.html', bytes: 900 }], findGzipBytes: 1001, fileCount: 11, buildSeconds: 61 };
  const b = checkBudgets(m, limits);
  assert.equal(b.length, 5);
  assert.ok(b[0].includes('/big/index.html') && b[1].includes('/big2/index.html'));
  assert.ok(!b.some((x) => x.includes('/small/')));
  assert.ok(b.some((x) => x.startsWith('Find initial load')) && b.some((x) => x.startsWith('File count')) && b.some((x) => x.startsWith('Build time')));
});
