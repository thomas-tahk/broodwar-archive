import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSearch, normalize, fromParams, toParams } from '../src/lib/search.js';
import { buildRecords } from '../tools/search/records.js';
import { loadCatalog } from '../tools/catalog/load.js';

// Fictional records. Fields mirror buildRecords output.
const rec = (o) => ({ kind: 'game', players: [], names: [], title: '', eventName: null, mapName: null, year: null, tier: null, league: null, matchup: null, map: null, grade: 'none', ...o });
const RECORDS = [
  rec({ id: 'g1', title: 'Alpha vs Bravo', names: ['Alpha', 'Bravo'], players: ['alpha', 'bravo'], eventName: '2001 SKY OSL', year: 2001, tier: 'big', league: 'osl', matchup: 'PT', map: 'm1', mapName: 'Neo Vertigo', grade: 'B' }),
  rec({ id: 'g2', title: 'Alpha vs Charlie', names: ['Alpha', 'Charlie'], players: ['alpha', 'charlie'], eventName: '2001 SKY OSL', year: 2001, tier: 'big', league: 'osl', matchup: 'TZ', map: 'm2', mapName: 'Incubus', grade: 'X' }),
  rec({ id: 'g3', title: 'Bravo vs Charlie', names: ['Bravo', 'Charlie'], players: ['bravo', 'charlie'], eventName: '2002 MSL', year: 2002, tier: 'mid', league: 'msl', matchup: 'PT', map: 'm1', mapName: 'Neo Vertigo', grade: 'A' }),
  rec({ id: 'g4', title: 'Zoë vs Delta', names: ['Zoë', 'Delta'], players: ['zoe', 'delta'], eventName: '2002 MSL', year: 2002, tier: 'mid', league: 'msl', matchup: null, grade: 'none' }),
  rec({ id: 'i1', kind: 'interview', title: 'Alpha interview', names: ['Alpha'], players: ['alpha'], year: 2001, league: 'osl', tier: 'big', grade: null }),
];
const search = createSearch(RECORDS);
const ids = (r) => r.results.map((x) => x.id);

test('empty query and selection returns everything', () => {
  const r = search('', {});
  assert.deepEqual(ids(r), ['g1', 'g2', 'g3', 'g4', 'i1']);
  assert.equal(r.counts.total, 5);
});

test('text matches player, event, map, item title; case and diacritics insensitive', () => {
  assert.deepEqual(ids(search('BRAVO')), ['g1', 'g3']);
  assert.deepEqual(ids(search('msl')), ['g3', 'g4']);
  assert.deepEqual(ids(search('incubus')), ['g2']);
  assert.deepEqual(ids(search('interview')), ['i1']);
  assert.deepEqual(ids(search('zoe')), ['g4']);
  assert.deepEqual(ids(search('ZOË')), ['g4']);
  assert.equal(normalize('Éé Zoë'), 'ee zoe');
});

test('every word must match; no match gives empty results, not an error', () => {
  assert.deepEqual(ids(search('alpha osl')), ['g1', 'g2']);
  assert.deepEqual(ids(search('alpha msl')), []);
  assert.equal(search('nope').counts.total, 0);
});

test('each filter on its own', () => {
  assert.deepEqual(ids(search('', { kind: ['interview'] })), ['i1']);
  assert.deepEqual(ids(search('', { kind: ['game'] })), ['g1', 'g2', 'g3', 'g4']);
  assert.deepEqual(ids(search('', { year: [2002] })), ['g3', 'g4']);
  assert.deepEqual(ids(search('', { tier: ['mid'] })), ['g3', 'g4']);
  assert.deepEqual(ids(search('', { league: ['osl'] })), ['g1', 'g2', 'i1']);
  assert.deepEqual(ids(search('', { player: ['charlie'] })), ['g2', 'g3']);
  assert.deepEqual(ids(search('', { matchup: ['PT'] })), ['g1', 'g3']);
  assert.deepEqual(ids(search('', { map: ['m1'] })), ['g1', 'g3']);
  assert.deepEqual(ids(search('', { grade: ['X'] })), ['g2']);
  assert.deepEqual(ids(search('', { grade: ['none'] })), ['g4']);
});

test('values inside one facet are OR, across facets AND, with text on top', () => {
  assert.deepEqual(ids(search('', { year: [2001, 2002] })), ['g1', 'g2', 'g3', 'g4', 'i1']);
  assert.deepEqual(ids(search('', { league: ['osl'], year: ['2001'], kind: ['game'] })), ['g1', 'g2']);
  assert.deepEqual(ids(search('alpha', { matchup: ['PT', 'TZ'], league: ['osl'] })), ['g1', 'g2']);
  assert.deepEqual(ids(search('bravo', { league: ['osl'], year: [2002] })), []);
});

test('counts: each option shows what picking it would give, own facet excluded', () => {
  const { counts } = search('', { league: ['osl'] });
  assert.equal(counts.total, 3);
  assert.deepEqual(counts.league, { osl: 3, msl: 2 });
  assert.deepEqual(counts.year, { 2001: 3, 2002: 0 });
  assert.deepEqual(counts.kind, { game: 2, interview: 1 });
  assert.equal(counts.matchup.PT, 1);
  assert.equal(counts.player.alpha, 3);
});

test('counts honour the text query and keep zero-count options', () => {
  const { counts } = search('bravo', {});
  assert.equal(counts.total, 2);
  assert.equal(counts.year['2001'], 1);
  assert.equal(counts.year['2002'], 1);
  assert.equal(counts.player.delta, 0);
  assert.equal(counts.map.m2, 0);
});

test('count shown for a selected option equals the result count', () => {
  const r = search('', { league: ['osl'], year: ['2001'] });
  assert.equal(r.counts.league.osl, r.results.length);
  assert.equal(r.counts.year['2001'], r.results.length);
});

test('URL params round-trip', () => {
  const sel = { league: ['osl'], year: ['2001', '2002'], matchup: ['PT'] };
  const p = toParams('  alpha ', sel);
  assert.equal(p.toString(), 'q=alpha&year=2001%2C2002&league=osl&mu=PT');
  assert.deepEqual(fromParams(new URLSearchParams(p.toString())), { query: 'alpha', selection: sel });
  assert.equal(toParams('', {}).toString(), '');
  assert.deepEqual(fromParams(new URLSearchParams('bogus=1')), { query: '', selection: {} });
});

test('buildRecords from the fixture catalog: games and the item', () => {
  const { records, labels } = buildRecords(loadCatalog('test/fixtures/catalog'));
  const games = records.filter((r) => r.kind === 'game');
  assert.equal(games.length, 9);
  const item = records.find((r) => r.kind === 'interview');
  assert.equal(item.url, 'items/fixture-interview/', 'Find item rows point to the item page, not the external url');
  assert.deepEqual(item.players, ['alpha']);
  assert.equal(item.league, 'fixture-series');
  assert.equal(labels.league['fixture-series'], 'Fixture Series');
  assert.equal(games.find((g) => g.id === 'game:fixture-league/final#2').grade, 'X');
  assert.equal(games.find((g) => g.matchup === 'TZ').year, 2000);
  assert.equal(games.filter((g) => g.matchup === null).length, 2);
  const s = createSearch(records);
  assert.equal(s('', { player: ['alpha'], kind: ['game'] }).results.length, 8);
});

const mini = (over = {}) => ({
  events: [{ id: 'ev', name: 'ev', league: '스타리그', year: 2003, tier: 'mid', series: null }],
  players: [{ id: 'alpha', name: 'Alpha', hangul: '알파' }],
  maps: [], series: [],
  matches: [{ id: 'm', event: 'ev', stage: null, group: null, date: null, players: [null, 'alpha'], games: [{ set: 1, map: null, races: [null, null], winner: 'alpha', copies: [] }] }],
  items: [],
  ...over,
});

test('null player keeps positions: names/players stay aligned, facets skip the null', () => {
  const { records } = buildRecords(mini());
  const g = records[0];
  assert.deepEqual(g.players, ['alpha', null]); // display order is by name, not catalog order (see tools/catalog/sides.js)
  assert.deepEqual(g.names, ['Alpha', null]);
  assert.equal(g.title, 'Alpha vs Unknown');
  const s = createSearch(records);
  assert.equal(s('alpha').results.length, 1);
  assert.deepEqual(Object.keys(s('').counts.player), ['alpha']);
});

test('player hangul and league names are searchable', () => {
  const s = createSearch(buildRecords(mini()).records);
  assert.equal(s('알파').results.length, 1);
  assert.equal(s('스타리그').results.length, 1);
});

test('non-Latin league without a series falls back to the event id, with a label', () => {
  const { records, labels } = buildRecords(mini());
  assert.equal(records[0].league, 'ev');
  assert.equal(labels.league.ev, '스타리그');
});

test('item linked only through a match ref inherits event, league, tier, year', () => {
  const item = { id: 'it', kind: 'article', title: 'Recap', date: null, urls: ['https://example.com/x'], links: { about: ['match:ev/m'] } };
  const { records } = buildRecords(mini({ items: [item] }));
  const r = records.find((x) => x.kind === 'article');
  assert.deepEqual([r.event, r.league, r.tier, r.year], ['ev', 'ev', 'mid', 2003]);
});

import { byKindDateId, firstShardKey, pruneSelection } from '../src/lib/search.js';
import { shardRecords } from '../tools/search/records.js';

test('shardRecords: every record lands in its year shard, undated last, counts match', () => {
  const recs = [rec({ id: 'a', year: 2002 }), rec({ id: 'b', year: 2001 }), rec({ id: 'c', year: null }), rec({ id: 'd', year: 2002 })];
  const { manifest, shards } = shardRecords({ records: recs, labels: { player: {} } });
  assert.deepEqual(manifest.shards, [{ key: '2001', count: 1 }, { key: '2002', count: 2 }, { key: 'none', count: 1 }]);
  assert.deepEqual(shards.get('2002').map((r) => r.id), ['a', 'd']);
  assert.deepEqual(manifest.labels, { player: {} });
});

test('firstShardKey: newest named year, else newest year, else first shard', () => {
  const keys = ['1999', '2001', '2015', 'none'];
  assert.equal(firstShardKey(keys, ['2001', '1999']), '2001');
  assert.equal(firstShardKey(keys, ['1850']), '2015');
  assert.equal(firstShardKey(keys), '2015');
  assert.equal(firstShardKey(['none']), 'none');
});

test('pruneSelection drops unknown values, keeps facets it cannot vouch for', () => {
  const out = pruneSelection({ year: ['1999', '2001'], kind: ['x'] }, { year: ['2001'] });
  assert.deepEqual(out, { year: ['2001'], kind: ['x'] });
});

test('merging shards and sorting gives the same order as buildRecords', () => {
  const built = buildRecords(loadCatalog('test/fixtures/catalog'));
  const { shards } = shardRecords(built);
  const merged = [...shards.values()].reverse().flat().sort(byKindDateId);
  assert.deepEqual(merged.map((r) => r.id), built.records.map((r) => r.id));
});
