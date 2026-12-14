// Help-wanted gaps (issue #17). Pure: derived from events + matches, nothing stored.
import { isGap } from '../../tools/catalog/grades.js';

const TIER_RANK = { big: 0, mid: 1, small: 2 };
/** The site's one place that maps a help action to an issue template and the fields to prefill from a record ("event" or "event/match").
 *  Template names and field ids are copied from tools/submit/forms.js (kept out of the site bundle); test/help.test.js fails if they drift. */
const split = (recordId) => { const [event, match] = recordId.split('/'); return { event, match }; };
export const FORMS = {
  copy: { template: 'submit-copy.yml', fields: (recordId, game) => { const { event, match } = split(recordId); return { event_id: event, match_id: match, ...(game ? { game_number: String(game) } : {}) }; } },
  info: { template: 'submit-fix.yml', fields: (recordId) => ({ record: `${recordId.includes('/') ? 'match' : 'event'}:${recordId}` }) },
  addmatch: { template: 'submit-match.yml', fields: (recordId) => ({ event_id: split(recordId).event }) },
};
/** Button text per form. */
export const FORM_LABELS = { copy: 'Add a copy', info: 'Help fill this', addmatch: 'Add a missing match' };
const COMPLETENESS_WORDS = { stub: 'Barely filled in', partial: 'Partly filled in' };
export const GAP_TYPES = [
  { key: 'event', title: 'Events with details incomplete', one: 'Event with details incomplete', form: 'info' },
  { key: 'match', title: 'Matches with details incomplete', one: 'Match with details incomplete', form: 'info' },
  { key: 'nocopy', title: 'Matches with a game lacking a good copy', one: 'Match with a game lacking a good copy', form: 'copy' },
  { key: 'nogames', title: 'Matches with no games catalogued', one: 'Match with no games catalogued', form: 'info' },
  { key: 'nofields', title: 'Matches missing a date, winner or score', one: 'Match missing a date, winner or score', form: 'info' },
  { key: 'games', title: 'Events with games not catalogued yet', one: 'Event with games not catalogued yet', form: 'addmatch' },
];

/** A game still needing a copy: not known lost and no copy graded A-C (a lone grade D copy still counts). */
const needsCopy = (g) => !g.lost && isGap(g);
/** "no known copy" only when the game has no copy at all; otherwise copies exist but none is graded A-C. */
const copyWord = (games) => (games.every((g) => g.copies.length === 0) ? 'no known copy' : 'no good copy yet');
const unfinished = (r) => r.completeness !== 'complete';
const missingFields = (m) => [!m.date && 'date', !m.winner && 'winner', !m.score && 'score'].filter(Boolean);

/** Issue-form URL: title prefilled with the record id, plus the form's fields. `game` (optional) prefills the copy form's game number. */
export function formUrl(repoUrl, form, { recordId, game }) {
  const f = FORMS[form];
  const q = new URLSearchParams({ template: f.template, title: `[${recordId}] `, ...f.fields(recordId, game) });
  return `${repoUrl}/issues/new?${q}`;
}

/** Plain-words list of what a record page is missing. Each item: { text, form, game?, label }. Empty when nothing is. */
export function missingItems(rec, eventMatches = []) {
  const items = [];
  if (unfinished(rec)) {
    const why = { stub: 'Only a stub so far: results and details are mostly unfilled.', partial: 'Partly filled in: some results or details are still missing.' };
    items.push({ text: why[rec.completeness] ?? 'Results or details are incomplete.', form: 'info', label: 'Help fill this' });
  }
  if (rec.event) {
    const miss = missingFields(rec);
    if (miss.length && !unfinished(rec)) items.push({ text: `Missing ${miss.join(', ')}.`, form: 'info', label: 'Help fill this' });
    if (rec.games.length === 0) items.push({ text: 'No games catalogued.', form: 'info', label: 'Help fill this' });
    for (const g of rec.games.filter(needsCopy)) {
      items.push({ text: `Game ${g.set} has ${copyWord([g])}.`, form: 'copy', game: g.set, label: `Add a copy of game ${g.set}` });
    }
    return items;
  }
  const missing = rec.expected_games != null ? rec.expected_games - eventMatches.reduce((n, m) => n + m.games.length, 0) : 0;
  if (missing > 0) items.push({ text: `${missing} expected ${missing === 1 ? 'game is' : 'games are'} not catalogued yet.`, form: 'addmatch', label: 'Add a missing match' });
  else if (eventMatches.length === 0) items.push({ text: 'No matches catalogued yet.', form: 'addmatch', label: 'Add a missing match' });
  else if (unfinished(rec)) items.push({ text: 'Some matches may not be catalogued yet.', form: 'addmatch', label: 'Add a missing match' });
  return items;
}

/** One row per gap, sorted big tier first, then year (oldest first), then record id. */
export function helpRows(events, matches) {
  const byEvent = new Map(events.map((e) => [e.id, e]));
  const rows = [];
  const add = (type, e, rec, detail) => rows.push({
    type, tier: e.tier, year: e.year, event: e.id, id: rec.id,
    recordId: rec.fullId ?? rec.id, isMatch: Boolean(rec.event), rec, detail,
  });
  const gamesIn = new Map();
  const matchCount = new Set(matches.map((m) => m.event));
  for (const m of matches) gamesIn.set(m.event, (gamesIn.get(m.event) ?? 0) + m.games.length);
  for (const e of events) {
    if (unfinished(e)) add('event', e, e, COMPLETENESS_WORDS[e.completeness] ?? e.completeness);
    const short = e.expected_games != null ? e.expected_games - (gamesIn.get(e.id) ?? 0) : 0;
    if (short > 0) add('games', e, e, `Games not catalogued yet (${short} expected)`);
    else if (!matchCount.has(e.id)) add('games', e, e, 'Games not catalogued yet');
  }
  for (const m of matches) {
    const e = byEvent.get(m.event);
    const miss = missingFields(m);
    if (unfinished(m)) add('match', e, m, COMPLETENESS_WORDS[m.completeness] ?? m.completeness);
    else if (miss.length) add('nofields', e, m, `missing ${miss.join(', ')}`);
    if (m.games.length === 0) add('nogames', e, m, 'No games catalogued');
    const bare = m.games.filter(needsCopy);
    const word = copyWord(bare);
    if (bare.length) add('nocopy', e, m, bare.length === m.games.length ? word : `${bare.length} of ${m.games.length} games have ${word}`);
  }
  return rows.sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.year - b.year || a.recordId.localeCompare(b.recordId));
}

/** Rows merged to one entry per record, so a match with several gaps is listed once: { ...firstRow, details: [...], forms: ['info', 'copy'] }. Order of first appearance. */
export function helpRecords(rows) {
  const byRecord = new Map();
  for (const r of rows) {
    const form = GAP_TYPES.find((t) => t.key === r.type).form;
    if (!byRecord.has(r.recordId)) byRecord.set(r.recordId, { ...r, details: [], forms: [], types: [] });
    const rec = byRecord.get(r.recordId);
    rec.details.push(r.detail);
    rec.types.push(r.type);
    if (!rec.forms.includes(form)) rec.forms.push(form);
  }
  return [...byRecord.values()];
}

/** Events with their help records: [{ event, records }], big tier first then oldest first. Events with no gaps come last with empty `records`. */
export function helpByEvent(events, matches) {
  const byEvent = new Map();
  for (const r of helpRecords(helpRows(events, matches))) {
    if (!byEvent.has(r.event)) byEvent.set(r.event, []);
    byEvent.get(r.event).push(r);
  }
  const byId = new Map(events.map((e) => [e.id, e]));
  const withGaps = [...byEvent.keys()].map((id) => ({ event: byId.get(id), records: byEvent.get(id) }));
  const complete = events.filter((e) => !byEvent.has(e.id)).map((event) => ({ event, records: [] }));
  return [...withGaps, ...complete];
}

/** One event's records split into the event's own gap (or null) and its matches' gaps. */
export function splitEventRecords(records) {
  return { own: records.find((r) => !r.isMatch) ?? null, matches: records.filter((r) => r.isMatch) };
}
