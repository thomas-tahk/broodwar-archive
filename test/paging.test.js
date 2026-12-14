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
  const rows = [{ type: 'nofields', recordId: 'e/m', detail: 'missing score' }, { type: 'nocopy', recordId: 'e/m', detail: 'no known copy' }, { type: 'match', recordId: 'e/n', detail: 'stub' }];
  const recs = helpRecords(rows);
  assert.equal(recs.length, 2);
  assert.deepEqual([recs[0].details, recs[0].forms], [['missing score', 'no known copy'], ['info', 'copy']]);
});

test('helpByEvent: events with gaps first (big tier first), gap-free events last with no records', () => {
  const events = [ev('clean', 'big'), ev('small-gap', 'small', 'partial'), ev('big-gap', 'big', 'partial')];
  const got = helpByEvent(events, [match('clean', 'm', { games: [{ set: 1, copies: [{ url: 'x', grade: 'B' }] }] })]);
  assert.deepEqual(got.map((g) => [g.event.id, g.records.length]), [['big-gap', 1], ['small-gap', 1], ['clean', 0]]);
});

// capYear / yearCounts / regroup / flattenGroups / matchesInRoundOrder
import { capYear, yearCounts } from '../src/lib/home.js';
import { regroup, flattenGroups, matchesInRoundOrder } from '../src/lib/catalog.js';

const entries = (n, kind = 'event') => Array.from({ length: n }, (_, i) => ({ label: `${kind}${i}`, href: `/${kind}${i}/`, kind }));

test('capYear trims bands and chips, counts what is hidden, and counts events and items apart', () => {
  const y = capYear({ year: 2001, bands: entries(8), chips: [...entries(10), ...entries(5, 'interview')] });
  assert.deepEqual([y.bands.length, y.chips.length, y.total, y.hidden, y.nEvents, y.nItems], [6, 12, 23, 5, 18, 5]);
});

test('capYear leaves a small year alone (hidden 0)', () => {
  const y = capYear({ year: 2002, bands: entries(2), chips: entries(3) });
  assert.deepEqual([y.bands.length, y.chips.length, y.hidden], [2, 3, 0]);
});

test('yearCounts uses singular and plural and skips zero parts', () => {
  assert.equal(yearCounts({ nEvents: 14, nItems: 3 }), '14 events and 3 articles and videos');
  assert.equal(yearCounts({ nEvents: 1, nItems: 1 }), '1 event and 1 article or video');
  assert.equal(yearCounts({ nEvents: 2, nItems: 0 }), '2 events');
});

test('flattenGroups then regroup gives the same groups back; a page cut mid-group regroups its part', () => {
  const groups = [
    { event: { id: 'a' }, rows: [{ match: { id: 1 }, game: 1 }, { match: { id: 2 }, game: 1 }] },
    { event: { id: 'b' }, rows: [{ match: { id: 3 }, game: 1 }] },
  ];
  const flat = flattenGroups(groups);
  assert.deepEqual(flat.map((r) => r.event.id), ['a', 'a', 'b']);
  assert.deepEqual(regroup(flat), groups);
  assert.deepEqual(regroup(flat.slice(1, 3)).map((g) => [g.event.id, g.rows.length]), [['a', 1], ['b', 1]]);
  assert.deepEqual(regroup([]), []);
});

test('matchesInRoundOrder: earlier rounds first, final last, tiebreakers with their round, nothing lost', () => {
  const m = (id, stage, group) => ({ id, stage, group });
  const input = [m('f', 'Final'), m('s', 'Semifinal'), m('q2', 'Round of 8', 'B'), m('q1', 'Round of 8', 'A'), m('t', 'Round of 8 tiebreaker', 'A')];
  const ids = matchesInRoundOrder(input).map((x) => x.id);
  assert.equal(ids.at(-1), 'f');
  assert.ok(ids.indexOf('s') > Math.max(ids.indexOf('q1'), ids.indexOf('q2'), ids.indexOf('t')));
  assert.deepEqual([...ids].sort(), ['f', 'q1', 'q2', 's', 't']);
});

import { showingText } from '../src/lib/paging.js';
test('showingText: plural range, and a single item reads "match 101 of 101"', () => {
  assert.equal(showingText('match', 'matches', 1, 100, 250), 'matches 1–100 of 250');
  assert.equal(showingText('match', 'matches', 2, 100, 250, { withTotal: false }), 'matches 101–200');
  assert.equal(showingText('match', 'matches', 2, 100, 101), 'match 101 of 101');
  assert.equal(showingText('game', 'games', 2, 100, 101, { withTotal: false }), 'game 101');
});
