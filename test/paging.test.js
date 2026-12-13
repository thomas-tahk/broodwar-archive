import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pagerEntries, rangeText, pagePath } from '../src/lib/paging.js';
import { helpRecords, helpByEvent } from '../src/lib/help.js';

test('pagerEntries: first, last and two around current, gaps where pages are skipped', () => {
  assert.deepEqual(pagerEntries(1, 3), [1, 2, 3]);
  assert.deepEqual(pagerEntries(1, 30), [1, 2, 3, 'gap', 30]);
  assert.deepEqual(pagerEntries(15, 30), [1, 'gap', 13, 14, 15, 16, 17, 'gap', 30]);
  assert.deepEqual(pagerEntries(30, 30), [1, 'gap', 28, 29, 30]);
});

test('rangeText and pagePath', () => {
  assert.equal(rangeText(2, 100, 1234), '101–200 of 1,234');
  assert.equal(rangeText(13, 100, 1234), '1,201–1,234 of 1,234');
  assert.equal(pagePath('/b/players/x/', 1), '/b/players/x/');
  assert.equal(pagePath('/b/players/x/', 3), '/b/players/x/3/');
});

const ev = (id, tier, completeness = 'complete') => ({ id, tier, year: 2000, completeness, name: id });
const match = (event, id, over = {}) => ({ id, event, fullId: `${event}/${id}`, completeness: 'complete', date: 'd', winner: 'a', score: '1-0', games: [{ set: 1, copies: [] }], ...over });

test('helpRecords lists a match once with every detail and one form per kind', () => {
  const rows = [{ type: 'nofields', recordId: 'e/m', detail: 'missing score' }, { type: 'nocopy', recordId: 'e/m', detail: 'no copy known' }, { type: 'match', recordId: 'e/n', detail: 'stub' }];
  const recs = helpRecords(rows);
  assert.equal(recs.length, 2);
  assert.deepEqual([recs[0].details, recs[0].forms], [['missing score', 'no copy known'], ['info', 'copy']]);
});

test('helpByEvent: events with gaps first (big tier first), gap-free events last with no records', () => {
  const events = [ev('clean', 'big'), ev('small-gap', 'small', 'partial'), ev('big-gap', 'big', 'partial')];
  const got = helpByEvent(events, [match('clean', 'm', { games: [{ set: 1, copies: [{ url: 'x' }] }] })]);
  assert.deepEqual(got.map((g) => [g.event.id, g.records.length]), [['big-gap', 1], ['small-gap', 1], ['clean', 0]]);
});
