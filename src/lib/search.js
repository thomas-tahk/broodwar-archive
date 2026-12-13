// Pure search over the prebuilt record list (year shards under /find/shards/). The ONLY seam the Find page
// uses: swap the body for Pagefind later without touching the UI. No DOM, no fetch.
// Choice: year-sharded JSON, not Pagefind. Find needs exact facet counts over every filter at once, which
// Pagefind's index cannot give without loading its filter data anyway; shards keep this pure function as is.
// First paint needs the manifest plus one shard (~1/14 of the data); the other years load in the background.

/** Facet name -> record field. OR within one facet, AND across facets. */
export const FACETS = {
  kind: 'kind', year: 'year', tier: 'tier', league: 'league',
  player: 'players', matchup: 'matchup', map: 'map', grade: 'grade',
};

/** Lowercase, strip diacritics. */
export const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Display order of the record list: games first, then items; each by date (undated last), then id. */
export const byKindDateId = (a, b) => (a.kind === 'game' ? 0 : 1) - (b.kind === 'game' ? 0 : 1)
  || (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.id.localeCompare(b.id);

/** Shard file key of a record: its year, or "none" when undated. */
export const shardKey = (record) => String(record.year ?? 'none');

const valuesOf = (record, facet) => {
  const v = record[FACETS[facet]];
  return (Array.isArray(v) ? v : [v]).filter((x) => x != null).map(String);
};
const passes = (record, selection, facet) => {
  const want = (selection?.[facet] ?? []).map(String);
  return want.length === 0 || valuesOf(record, facet).some((v) => want.includes(v));
};

/**
 * createSearch(records) -> search(query, selection) -> { results, counts }.
 * selection: { kind, year, tier, league, player, matchup, map, grade } each an optional array of values.
 * counts[facet][value] = results if that value were picked in its own facet, other facets as selected
 * (so picking more than one value in a facet widens it, the usual faceted-search count).
 * counts.total = results.length. Values in the catalog that match nothing count 0.
 */
export function createSearch(records) {
  const facets = Object.keys(FACETS);
  const haystacks = records.map((r) => normalize([r.title, ...(r.names ?? []).filter(Boolean), ...(r.aka ?? []), r.eventName, r.mapName].filter(Boolean).join(' ')));
  const zero = Object.fromEntries(facets.map((f) => [f, {}]));
  for (const r of records) for (const f of facets) for (const v of valuesOf(r, f)) zero[f][v] = 0;

  return function search(query = '', selection = {}) {
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    const counts = Object.fromEntries(facets.map((f) => [f, { ...zero[f] }]));
    const results = [];
    records.forEach((r, i) => {
      if (!tokens.every((t) => haystacks[i].includes(t))) return;
      const failing = facets.filter((f) => !passes(r, selection, f));
      if (failing.length > 1) return;
      if (failing.length === 0) results.push(r);
      for (const f of facets) {
        if (failing.length === 1 && failing[0] !== f) continue;
        for (const v of valuesOf(r, f)) counts[f][v] += 1;
      }
    });
    counts.total = results.length;
    return { results, counts };
  };
}

const PARAM_OF = { kind: 'kind', year: 'year', tier: 'tier', league: 'league', player: 'player', matchup: 'mu', map: 'map', grade: 'grade' };

/** URLSearchParams -> { query, selection }. Unknown params are ignored. */
export function fromParams(params) {
  const selection = {};
  for (const [facet, key] of Object.entries(PARAM_OF)) {
    const list = (params.get(key) ?? '').split(',').filter(Boolean);
    if (list.length) selection[facet] = list;
  }
  return { query: params.get('q') ?? '', selection };
}

/** (query, selection) -> URLSearchParams; empty parts omitted. */
export function toParams(query, selection) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  for (const [facet, key] of Object.entries(PARAM_OF)) {
    if (selection[facet]?.length) params.set(key, selection[facet].join(','));
  }
  return params;
}

/** The one shard to load before first paint: the newest year named in the URL, else the newest year, else the first shard. */
export function firstShardKey(keys, namedYears = []) {
  const newest = (list) => list.filter((k) => k !== 'none').sort((a, b) => Number(a) - Number(b)).at(-1);
  return newest(namedYears.filter((y) => keys.includes(y))) ?? newest(keys) ?? keys[0];
}

/** Drop selected values not in `valid` (facet -> array of known values). Facets missing from `valid` are kept as is. */
export function pruneSelection(selection, valid) {
  return Object.fromEntries(Object.entries(selection).map(([f, vs]) => [f, f in valid ? vs.filter((v) => valid[f].includes(v)) : vs]));
}
