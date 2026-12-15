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
/** The one place that words an unfinished record: `row` on the help-wanted list, `panel` in a record page's "What's missing". */
const COMPLETENESS_WORDS = {
  stub: { row: 'Barely filled in', panel: 'Only a stub so far: results and details are mostly unfilled.' },
  partial: { row: 'Partly filled in', panel: 'Partly filled in: some results or details are still missing.' },
};
export const GAP_TYPES = [
  { key: 'event', title: 'Events with details incomplete', one: 'Event with details incomplete', form: 'info' },
  { key: 'match', title: 'Matches with details incomplete', one: 'Match with details incomplete', form: 'info' },
  { key: 'nocopy', title: 'Matches with a game lacking a good copy', one: 'Match with a game lacking a good copy', form: 'copy' },
  { key: 'nogames', title: 'Matches with no games catalogued', one: 'Match with no games catalogued', form: 'info' },
  { key: 'nofields', title: 'Matches missing a date, winner or score', one: 'Match missing a date, winner or score', form: 'info' },
  { key: 'games', title: 'Events with games not catalogued yet', one: 'Event with games not catalogued yet', form: 'addmatch' },
];
const FORM_OF_TYPE = Object.fromEntries(GAP_TYPES.map((t) => [t.key, t.form]));

/** A game still needing a copy: not known lost and no copy graded A-C (a lone grade D copy still counts). */
const needsCopy = (g) => !g.lost && isGap(g);
/** "no known copy" only when nothing has a copy at all; otherwise copies exist but none is graded A-C. */
const copyWord = (noCopies) => (noCopies ? 'no known copy' : 'no good copy yet');
const unfinished = (r) => r.completeness !== 'complete';
const missingFields = (m) => [!m.date && 'date', !m.winner && 'winner', !m.score && 'score'].filter(Boolean);
const gap = (type, text, detail, extra = {}) => ({ type, form: FORM_OF_TYPE[type], text, detail, ...extra });

/** Issue-form URL: title prefilled with the record id, plus the form's fields. `game` (optional) prefills the copy form's game number. */
export function formUrl(repoUrl, form, { recordId, game }) {
  const f = FORMS[form];
  const q = new URLSearchParams({ template: f.template, title: `[${recordId}] `, ...f.fields(recordId, game) });
  return `${repoUrl}/issues/new?${q}`;
}

function unfinishedGap(type, rec) {
  const words = COMPLETENESS_WORDS[rec.completeness];
  return gap(type, words?.panel ?? 'Results or details are incomplete.', words?.row ?? rec.completeness);
}

function eventGamesGap(event, matches) {
  const short = event.expected_games != null ? event.expected_games - matches.reduce((n, m) => n + m.games.length, 0) : 0;
  if (short > 0) return gap('games', `${short} expected ${short === 1 ? 'game is' : 'games are'} not catalogued yet.`, `Games not catalogued yet (${short} expected)`);
  if (matches.length === 0) return gap('games', 'No matches catalogued yet.', 'Games not catalogued yet');
  if (unfinished(event)) return gap('games', 'Some matches may not be catalogued yet.', 'Some matches may not be catalogued yet');
  return null;
}

function matchGaps(match) {
  const gaps = [];
  const miss = missingFields(match);
  if (unfinished(match)) gaps.push(unfinishedGap('match', match));
  else if (miss.length) gaps.push(gap('nofields', `Missing ${miss.join(', ')}.`, `missing ${miss.join(', ')}`));
  if (match.games.length === 0) gaps.push(gap('nogames', 'No games catalogued.', 'No games catalogued'));
  for (const g of match.games.filter(needsCopy)) {
    const noCopies = g.copies.length === 0;
    gaps.push(gap('nocopy', `Game ${g.set} has ${copyWord(noCopies)}.`, copyWord(noCopies), { game: g.set, noCopies }));
  }
  return gaps;
}

/** Everything a record is missing, typed and in display order, for an event (pass all of its matches) or a match.
 *  Gap: { type, form, text (record page wording), detail (help-wanted wording), game?, noCopies? }. The one source of the rules. */
export function gapsOf(rec, eventMatches = []) {
  if (rec.event) return matchGaps(rec);
  const gaps = unfinished(rec) ? [unfinishedGap('event', rec)] : [];
  const games = eventGamesGap(rec, eventMatches);
  return games ? [...gaps, games] : gaps;
}

/** Plain-words list of what a record page is missing. Each item: { text, form, game?, label }. Empty when nothing is. */
export function missingItems(rec, eventMatches = []) {
  return gapsOf(rec, eventMatches).map(({ text, form, game }) => ({
    text, form, ...(game != null ? { game } : {}), label: form === 'copy' ? `${FORM_LABELS.copy} of game ${game}` : FORM_LABELS[form],
  }));
}

/** One help-wanted detail per kind of gap; a match's per-game copy gaps read as one ("1 of 2 games have no known copy"). */
function detailsOf(rec, gaps) {
  const copyGaps = gaps.filter((g) => g.type === 'nocopy');
  const details = gaps.filter((g) => g.type !== 'nocopy').map((g) => g.detail);
  if (copyGaps.length === 0) return details;
  const word = copyWord(copyGaps.every((g) => g.noCopies));
  return [...details, copyGaps.length === rec.games.length ? word : `${copyGaps.length} of ${rec.games.length} games have ${word}`];
}

const unique = (list) => [...new Set(list)];
const bigFirst = (a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.year - b.year || a.recordId.localeCompare(b.recordId);

function helpRecord(event, rec, gaps) {
  return {
    tier: event.tier, year: event.year, event: event.id, id: rec.id, recordId: rec.fullId ?? rec.id, isMatch: Boolean(rec.event), rec,
    details: detailsOf(rec, gaps), forms: unique(gaps.map((g) => g.form)), types: unique(gaps.map((g) => g.type)),
  };
}

/** One entry per record that has any gap, big tier first, then year (oldest first), then record id. */
export function helpRecords(events, matches) {
  const eventById = new Map(events.map((e) => [e.id, e]));
  const matchesByEvent = Map.groupBy(matches, (m) => m.event);
  const entries = [
    ...events.map((e) => [e, e, gapsOf(e, matchesByEvent.get(e.id) ?? [])]),
    ...matches.map((m) => [eventById.get(m.event), m, gapsOf(m)]),
  ];
  return entries.filter(([, , gaps]) => gaps.length).map((entry) => helpRecord(...entry)).sort(bigFirst);
}

/** Events with their help records: [{ event, records }], big tier first then oldest first. Events with no gaps come last with empty `records`. */
export function helpByEvent(events, matches) {
  const byEvent = Map.groupBy(helpRecords(events, matches), (r) => r.event);
  const eventById = new Map(events.map((e) => [e.id, e]));
  const withGaps = [...byEvent.keys()].map((id) => ({ event: eventById.get(id), records: byEvent.get(id) }));
  const complete = events.filter((e) => !byEvent.has(e.id)).map((event) => ({ event, records: [] }));
  return [...withGaps, ...complete];
}

/** How many records have each kind of gap: { event: 3, nocopy: 12, ... }, for the totals on the help-wanted index. */
export function gapCounts(groups) {
  const counts = Object.fromEntries(GAP_TYPES.map((t) => [t.key, 0]));
  for (const { records } of groups) for (const r of records) for (const type of r.types) counts[type] += 1;
  return counts;
}

/** One event's records split into the event's own gap (or null) and its matches' gaps. */
export function splitEventRecords(records) {
  return { own: records.find((r) => !r.isMatch) ?? null, matches: records.filter((r) => r.isMatch) };
}
