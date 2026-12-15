import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpRecords, helpByEvent, gapsOf, formUrl, missingItems, FORMS } from '../src/lib/help.js';
import { FORMS as SUBMIT_FORMS } from '../tools/submit/forms.js';

test('every help form uses a real template and prefills only real field ids of it', () => {
  for (const [name, f] of Object.entries(FORMS)) {
    const form = Object.values(SUBMIT_FORMS).find((s) => s.file === f.template);
    assert.ok(form, `${name}: template ${f.template} exists in tools/submit/forms.js`);
    const ids = form.fields.map((x) => x.id);
    for (const key of Object.keys(f.fields('e/m', 1))) assert.ok(ids.includes(key), `${name}: "${key}" is a field of ${f.template}`);
  }
});

const ev = (id, tier, year, completeness = 'partial') => ({ id, tier, year, completeness, name: id });
const game = (copies = 0, lost = false) => ({ set: 1, lost, copies: Array.from({ length: copies }, () => ({ url: 'x', grade: 'B' })) });
const match = (event, id, over = {}) => ({
  id, event, fullId: `${event}/${id}`, completeness: 'complete', date: '2000-01-01', winner: 'a', score: '1-0', games: [game(1)], ...over,
});

test('helpRecords sorts big before mid before small, then year, then id', () => {
  const events = [ev('small-99', 'small', 1999), ev('big-02', 'big', 2002), ev('mid-01', 'mid', 2001), ev('big-01', 'big', 2001)];
  const rows = helpRecords(events, []);
  assert.deepEqual(rows.map((r) => r.recordId), ['big-01', 'big-02', 'mid-01', 'small-99']);
});

test('match rows inherit the event tier and year for sorting', () => {
  const events = [ev('mid-e', 'mid', 1999, 'complete'), ev('big-e', 'big', 2005, 'complete')];
  const matches = [match('mid-e', 'm1', { games: [game(0)] }), match('big-e', 'm2', { games: [game(0)] })];
  assert.deepEqual(helpRecords(events, matches).map((r) => r.recordId), ['big-e/m2', 'mid-e/m1']);
});

test('a match is not listed twice for unfinished and missing fields', () => {
  const rows = helpRecords([ev('e', 'big', 2000, 'complete')], [match('e', 'm', { completeness: 'stub', date: null })]);
  assert.deepEqual(rows.map((r) => r.types), [['match']]);
});

test('missing fields on a complete match get their own row', () => {
  const rows = helpRecords([ev('e', 'big', 2000, 'complete')], [match('e', 'm', { winner: null, score: null })]);
  assert.deepEqual(rows.map((r) => [r.types, r.details]), [[['nofields'], ['missing winner, score']]]);
});

test('all-lost matches are not in the no-copy list; others are', () => {
  const events = [ev('e', 'big', 2000, 'complete')];
  const matches = [match('e', 'lost', { games: [game(0, true), game(0, true)] }), match('e', 'none', { games: [game(0)] }), match('e', 'mixed', { games: [game(0, true), game(0)] })];
  assert.deepEqual(helpRecords(events, matches).map((r) => [r.types, r.recordId]), [[['nocopy'], 'e/mixed'], [['nocopy'], 'e/none']]);
});

test('formUrl: each form prefills exactly its own fields', () => {
  const copy = new URL(formUrl('https://gh.test/r', 'copy', { recordId: 'e/m', game: 2 }));
  assert.equal(copy.searchParams.get('template'), 'submit-copy.yml');
  assert.deepEqual([copy.searchParams.get('event_id'), copy.searchParams.get('match_id'), copy.searchParams.get('game_number')], ['e', 'm', '2']);
  const info = new URL(formUrl('https://gh.test/r', 'info', { recordId: 'e/m' }));
  assert.equal(info.searchParams.get('template'), 'submit-fix.yml');
  assert.equal(info.searchParams.get('record'), 'match:e/m');
  assert.equal(info.searchParams.get('title'), '[e/m] ');
  assert.equal(new URL(formUrl('https://gh.test/r', 'info', { recordId: 'e' })).searchParams.get('record'), 'event:e');
  const add = new URL(formUrl('https://gh.test/r', 'addmatch', { recordId: 'e' }));
  assert.deepEqual([add.searchParams.get('template'), add.searchParams.get('event_id')], ['submit-match.yml', 'e']);
});

test('missingItems: complete event none; stub event with expected games; match without copy', () => {
  assert.deepEqual(missingItems(ev('e', 'big', 2000, 'complete'), [match('e', 'm')]), []);
  const stub = { ...ev('e', 'big', 2000, 'stub'), expected_games: 5 };
  assert.deepEqual(missingItems(stub, [match('e', 'm')]).map((i) => i.form), ['info', 'addmatch']);
  const m = match('e', 'm', { games: [game(1), { ...game(0), set: 2 }, { ...game(0, true), set: 3 }] });
  assert.deepEqual(missingItems(m).map((i) => [i.form, i.game]), [['copy', 2]]);
});

test('complete match missing date/winner/score offers the fix form', () => {
  const m = match('e', 'm', { date: null, winner: null, score: null });
  assert.deepEqual(missingItems(m).map((i) => [i.form, i.text]), [['info', 'Missing date, winner, score.']]);
});

test('a match whose every game is lost has no copy gap', () => {
  assert.deepEqual(missingItems(match('e', 'm', { games: [game(0, true), game(0, true)] })), []);
});

test('a complete event with fewer games than expected still surfaces the gap', () => {
  const e = { ...ev('e', 'big', 2000, 'complete'), expected_games: 3 };
  assert.deepEqual(missingItems(e, [match('e', 'm')]).map((i) => i.form), ['addmatch']);
});

test('a stub or partial event offers "add a missing match" even with no expected_games, once', () => {
  assert.deepEqual(missingItems(ev('e', 'big', 2000, 'stub')).map((i) => i.form), ['info', 'addmatch']);
  assert.deepEqual(missingItems(ev('e', 'big', 2000, 'partial'), [match('e', 'm')]).map((i) => i.form), ['info', 'addmatch']);
  const both = { ...ev('e', 'big', 2000, 'partial'), expected_games: 5 };
  assert.equal(missingItems(both).filter((i) => i.form === 'addmatch').length, 1);
});

test('an event with fewer games catalogued than expected_games has a gap (so no Complete chip)', () => {
  const events = [{ ...ev('e', 'big', 2000, 'complete'), expected_games: 6 }];
  const rows = helpRecords(events, [match('e', 'm', { games: [game(1), game(1)] })]);
  assert.deepEqual(rows.map((r) => [r.types, r.recordId, r.details]), [[['games'], 'e', ['Games not catalogued yet (4 expected)']]]);
});

test('a game with no copy inside a match whose other game has one is a gap', () => {
  const rows = helpRecords([ev('e', 'big', 2000, 'complete')], [match('e', 'm', { games: [game(1), game(0)] })]);
  assert.deepEqual(rows.map((r) => [r.types, r.details]), [[['nocopy'], ['1 of 2 games have no known copy']]]);
});

test('helpByEvent: an event is complete (no records) only when nothing about it or its matches is missing', () => {
  const events = [{ ...ev('whole', 'big', 2000, 'complete'), expected_games: 1 }, { ...ev('short', 'big', 2001, 'complete'), expected_games: 3 }, ev('partlyCopied', 'big', 2002, 'complete')];
  const matches = [match('whole', 'm'), match('short', 'm'), match('partlyCopied', 'm', { games: [game(1), game(0)] })];
  const done = helpByEvent(events, matches).filter((g) => g.records.length === 0).map((g) => g.event.id);
  assert.deepEqual(done, ['whole']);
});

test('when helpByEvent says complete, missingItems is empty for the event and its matches', () => {
  const e = { ...ev('e', 'big', 2000, 'complete'), expected_games: 1 };
  const ms = [match('e', 'm')];
  assert.equal(helpByEvent([e], ms)[0].records.length, 0);
  assert.deepEqual(missingItems(e, ms), []);
  assert.deepEqual(missingItems(ms[0]), []);
});

const poor = (set = 1) => ({ set, lost: false, copies: [{ url: 'x', grade: 'D' }] });

test('a game whose only copy is graded D says "no good copy yet"; one with no copy at all says "no known copy"', () => {
  const ev1 = [ev('e', 'big', 2000, 'complete')];
  assert.deepEqual(helpRecords(ev1, [match('e', 'm', { games: [poor()] })]).flatMap((r) => r.details), ['no good copy yet']);
  assert.deepEqual(helpRecords(ev1, [match('e', 'm', { games: [game(0)] })]).flatMap((r) => r.details), ['no known copy']);
  assert.deepEqual(helpRecords(ev1, [match('e', 'm', { games: [game(1), poor(2)] })]).flatMap((r) => r.details), ['1 of 2 games have no good copy yet']);
  const items = missingItems(match('e', 'm', { games: [poor()] })).map((i) => i.text);
  assert.deepEqual(items, ['Game 1 has no good copy yet.']);
  assert.deepEqual(missingItems(match('e', 'm', { games: [game(0)] })).map((i) => i.text), ['Game 1 has no known copy.']);
});

test('a zero-match event: help-wanted lists a games gap and missingItems raises the add-match item; with matches present neither does', () => {
  const e = ev('e', 'big', 2000, 'complete');
  assert.deepEqual(helpRecords([e], []).map((r) => r.types), [['games']]);
  assert.deepEqual(missingItems(e, []).map((i) => i.form), ['addmatch']);
  assert.deepEqual(helpRecords([e], [match('e', 'm')]), []);
  assert.deepEqual(missingItems(e, [match('e', 'm')]), []);
});

test('a complete match with games: [] is a games gap, and its event is not Complete', () => {
  const e = ev('e', 'big', 2000, 'complete');
  const matches = [match('e', 'good'), match('e', 'empty', { games: [] })];
  assert.deepEqual(helpRecords([e], matches).map((r) => [r.types, r.recordId, r.details]), [[['nogames'], 'e/empty', ['No games catalogued']]]);
  assert.deepEqual(missingItems(matches[1]).map((i) => i.text), ['No games catalogued.']);
  const group = helpByEvent([e], matches)[0];
  assert.equal(group.records.length, 1);
});

test('an unfinished event that has matches: help-wanted offers "Add a missing match" exactly when the record page does', () => {
  const e = ev('e', 'big', 2000, 'partial');
  const ms = [match('e', 'm')];
  assert.deepEqual(missingItems(e, ms).map((i) => i.form), ['info', 'addmatch']);
  assert.deepEqual(helpByEvent([e], ms)[0].records[0].forms, ['info', 'addmatch']);
});

test('gapsOf: typed gaps, per-game copy gaps, one source for the record page and help-wanted', () => {
  const m = match('e', 'm', { completeness: 'partial', games: [game(1), { ...game(0), set: 2 }] });
  assert.deepEqual(gapsOf(m).map((g) => [g.type, g.form, g.game]), [['match', 'info', undefined], ['nocopy', 'copy', 2]]);
  assert.deepEqual(gapsOf(ev('e', 'big', 2000, 'stub')).map((g) => [g.type, g.form]), [['event', 'info'], ['games', 'addmatch']]);
});
