import { sideIndexes, orderedSides } from '../../tools/catalog/sides.js';
import path from 'node:path';
import { loadCatalog } from '../../tools/catalog/load.js';

const dir = path.resolve(process.cwd(), process.env.CATALOG_DIR || 'catalog');
const catalog = loadCatalog(dir);

const byId = (list) => new Map(list.map((x) => [x.id, x]));
const players = byId(catalog.players);
export const maps = byId(catalog.maps);
export const allPlayers = [...catalog.players].sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
export const allMaps = [...catalog.maps].sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
/** True when the id has a player record (so a page exists for it). */
export const hasPlayer = (id) => players.has(id);
export const events = [...catalog.events].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.id.localeCompare(b.id));

export const TIER_LABELS = { big: 'Big', mid: 'Mid', small: 'Small' };
export const COMPLETENESS_LABELS = { stub: 'Stub', partial: 'Partial', complete: 'Complete' };
export const KIND_LABELS = { 'individual-league': 'Individual league', 'team-league': 'Team league', international: 'International', cup: 'Cup', invitational: 'Invitational', showmatch: 'Showmatch' };

/** Matches of one event, dated first (ascending), undated last. */
export function matchesOf(eventId) {
  return catalog.matches
    .filter((m) => m.event === eventId)
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.id.localeCompare(b.id));
}

export const allMatches = catalog.matches;

export const series = byId(catalog.series);
export const items = catalog.items;
/** Ordered featured picks: [{ ref: "event:2001-sky-osl", blurb? }]. */
export const featured = catalog.featured;

/** Seasons (events) of one series, by year, newest first. */
export const eventsOfSeries = (seriesId) => events.filter((e) => e.series === seriesId);

/** Items whose links (about / from / features) include the ref, e.g. itemsLinkingTo("player:boxer"). */
export function itemsLinkingTo(ref) {
  return items.filter((item) => Object.values(item.links ?? {}).some((refs) => refs.includes(ref)));
}

/** The record a ref points to, or null. ref is "type:id" (match: "event/match"). */
export function resolveRef(ref) {
  const [type, ...rest] = ref.split(':');
  const id = rest.join(':');
  const lookup = {
    series: () => series.get(id),
    event: () => events.find((e) => e.id === id),
    match: () => catalog.matches.find((m) => m.fullId === id),
    player: () => players.get(id),
    map: () => maps.get(id),
    item: () => items.find((i) => i.id === id),
  }[type];
  const record = lookup?.();
  return record ? { type, record } : null;
}

export function playerOf(id) {
  return players.get(id) ?? { id, name: null, hangul: null, race: null };
}

/** Printed for a value nobody has recorded. Never the word "Unknown". */
export const NONE = '\u2014';
/** "a · b" without the empty parts. */
export const dotted = (...parts) => parts.filter(Boolean).join(' \u00b7 ');

/** Display name for a player id; 'Unknown' when no name is known. */
export const nameOf = (id) => playerOf(id).name ?? 'Unknown';
/** Name to print: a dash when none is known ('Unknown' stays a search/sort key only, never shown as data). */
export const shownName = (id) => playerOf(id).name ?? NONE;
/** Indexes into match.players in result-independent display order (see tools/catalog/sides.js). */
export const sideIdx = (m) => sideIndexes(m.players, nameOf);
export const orderedPlayers = (m) => orderedSides(m, nameOf);

export function host(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

/** Link to a page inside the site, through the base. */
export function href(p) {
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${p}`.replace(/\/+$/, '/');
}

/** "Round of 8 · Group A" style stage line for a match. */
export const stageOf = (m) => dotted(m.stage, m.group && `Group ${m.group}`);

export const REPO_URL = 'https://github.com/thomas-tahk/broodwar-archive';

/** "2001.12.28" style date; empty when undated. */
export const ymd = (d) => (d ? d.replaceAll('-', '.') : '');

const STAGE_ORDER = ['Round of 16', 'Round of 8', 'Semifinal', 'Third place', 'Final'];
/** Tab a match belongs to: tiebreakers sit with their round. */
export const stageTabOf = (m) => (m.stage ?? 'Other').replace(/ tiebreaker$/, '');
const stageRank = (s) => { const i = STAGE_ORDER.indexOf(s); return i < 0 ? STAGE_ORDER.length : i; };
const groupTitle = (m) => `${m.stage?.endsWith('tiebreaker') ? 'Tiebreaker ' : ''}${m.group ? `Group ${m.group}` : ''}`.trim();
/** Round tabs for a match list: [{ key, label, groups: [{ title, matches }] }], bracket order. */
export function stageTabs(matches) {
  const keys = [...new Set(matches.map(stageTabOf))].sort((a, b) => stageRank(a) - stageRank(b));
  return keys.map((key) => {
    const inTab = matches.filter((m) => stageTabOf(m) === key);
    const titles = [...new Set(inTab.map(groupTitle))];
    return { key, label: key.replace('Round of ', 'Ro'), groups: titles.map((title) => ({ title, matches: inTab.filter((m) => groupTitle(m) === title) })) };
  });
}

/** [a, b] score numbers, or null when the score is missing or not N-N. */
export const scorePair = (m) => (m.score && /^\d+-\d+$/.test(m.score) ? m.score.split('-') : null);
/** Score as "a–b" in the display order of the sides (`order` = sideIdx(m)); catalog order when omitted. */
export const scoreText = (m, order = [0, 1]) => { const p = scorePair(m); return p ? `${p[order[0]]}–${p[order[1]]}` : m.score ?? '?–?'; };
/** Winner's score first: "2-1" for a 1-2 catalog score when player[1] won. Raw score when it is not N-N or there is no winner. */
export const winnerScore = (m) => { const p = scorePair(m); const w = m.players.indexOf(m.winner); return p && w >= 0 ? `${p[w]}-${p[1 - w]}` : m.score ?? null; };

/** Race of side i when every known game agrees, else null (never the player's usual race). */
export function sideRace(match, i) {
  const known = new Set(match.games.map((g) => g.races?.[i] ?? null).filter(Boolean));
  return known.size === 1 ? [...known][0] : null;
}

export const copyCount = (m) => m.games.reduce((n, g) => n + (g.copies ?? []).length, 0);

/** Plain-word quality labels (letter grades stay visible but small). */
export const GRADE_WORDS = { A: 'Original', B: 'Re-encode', C: 'Degraded', D: 'Damaged', X: 'Footage lost' };
export const COPY_KINDS = { 'ogn-official': 'Original broadcast', 'ogn-ai-upscale': 'AI upscale', 'fan-upload': 'Fan upload', torrent: 'Torrent', other: 'Other copy' };

/** "41:25" when the grade note states a length; null otherwise (never guessed). */
export const lengthOf = (c) => c.grade_note?.match(/(\d{1,2}:\d{2}(?::\d{2})?) long/)?.[1] ?? null;

/** Embeddable player URL for a copy URL (YouTube no-cookie or archive.org), else null. */
export function embedOf(url, segment = null) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  const start = segment ? segment.start.split(':').reduce((s, n) => s * 60 + Number(n), 0) : 0;
  const id = h === 'youtube.com' ? u.searchParams.get('v') : h === 'youtu.be' ? u.pathname.slice(1) : null;
  if (id && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`;
  const item = h === 'archive.org' && u.pathname.match(/^\/details\/([^/]+)/)?.[1];
  return item ? `https://archive.org/embed/${item}${start ? `?start=${start}` : ''}` : null;
}

/** Match that follows `match` in its event: date, then bracket order, then id. Dated matches never lead to undated ones. */
export function nextMatchOf(match) {
  const order = (a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || stageRank(stageTabOf(a)) - stageRank(stageTabOf(b)) || a.id.localeCompare(b.id);
  const inEvent = catalog.matches.filter((m) => m.event === match.event).sort(order);
  const next = inEvent[inEvent.findIndex((m) => m.id === match.id) + 1] ?? null;
  return match.date && next && !next.date ? null : next;
}

/** "YouTube" (any YouTube host: www, m., music., youtu.be) or the host name, for "Open on ..." links. */
export const siteName = (url) => (/(^|\.)(youtube\.com|youtu\.be)$/.test(host(url)) ? 'YouTube' : host(url));

/** Latest known match date among rows, '' when none is dated. */
const latestDate = (rows) => rows.reduce((max, r) => (r.match.date && r.match.date > max ? r.match.date : max), '');
const byDateDesc = (a, b) => (b.match.date ?? '').localeCompare(a.match.date ?? '') || a.match.id.localeCompare(b.match.id) || a.game.set - b.game.set;

const gameRowIndex = (keysOf) => {
  const idx = new Map();
  for (const match of catalog.matches) {
    for (const game of match.games) {
      for (const key of new Set(keysOf(match, game))) {
        if (!idx.has(key)) idx.set(key, []);
        idx.get(key).push({ match, game });
      }
    }
  }
  return idx;
};
// Built once on first use, so a player or map page costs its own games, not a scan of every match.
let byPlayer; let byMap;
const rowsOfPlayer = (id) => (byPlayer ??= gameRowIndex((m) => m.players)).get(id) ?? [];
const rowsOnMap = (id) => (byMap ??= gameRowIndex((_, g) => [g.map].filter(Boolean))).get(id) ?? [];

/**
 * Game rows grouped by event. Groups: latest known match date desc, then year desc, then id. Rows inside a group: match date desc, undated last.
 * [{ event, rows: [{ match, game }] }]
 */
function groupByEvent(rows) {
  const buckets = new Map();
  for (const r of rows) {
    if (!buckets.has(r.match.event)) buckets.set(r.match.event, []);
    buckets.get(r.match.event).push(r);
  }
  return events
    .filter((event) => buckets.has(event.id))
    .map((event) => ({ event, rows: buckets.get(event.id).sort(byDateDesc) }))
    .sort((a, b) => (b.event.year ?? 0) - (a.event.year ?? 0) || latestDate(b.rows).localeCompare(latestDate(a.rows)) || a.event.id.localeCompare(b.event.id));
}
export const gamesOfPlayer = (id) => groupByEvent(rowsOfPlayer(id));
export const gamesOnMap = (id) => groupByEvent(rowsOnMap(id));

/** Groups flattened to one ordered list of { event, match, game } rows (what gets paged). */
export const flattenGroups = (groups) => groups.flatMap((g) => g.rows.map((r) => ({ event: g.event, ...r })));
/** Inverse of flattenGroups for one page: consecutive rows of the same event share a group. */
export function regroup(rows) {
  const groups = [];
  for (const r of rows) {
    if (groups.at(-1)?.event.id !== r.event.id) groups.push({ event: r.event, rows: [] });
    groups.at(-1).rows.push({ match: r.match, game: r.game });
  }
  return groups;
}

/** Matches in the order the event page lists them: bracket rounds, then groups inside a round. */
export const matchesInRoundOrder = (matches) => stageTabs(matches).flatMap((t) => t.groups.flatMap((g) => g.matches));

/** Where a ref lives on the site. */
export function refHref(type, record) {
  if (type === 'match') return href(`matches/${record.event}/${record.id}/`);
  const dir = { series: 'series', event: 'events', item: 'items', player: 'players', map: 'maps' }[type];
  return dir ? href(`${dir}/${record.id}/`) : null;
}

/** Name to show for any resolved record; matches read "<p1> vs <p2> · <event name>". */
export function labelOf(type, r) {
  if (type !== 'match') return r.name ?? r.title ?? r.id;
  const eventName = events.find((e) => e.id === r.event)?.name ?? r.event;
  return `${orderedPlayers(r).map(shownName).join(' vs ')} · ${eventName}`;
}
