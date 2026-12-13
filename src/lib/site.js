// Previews and superseded copies are built with SITE_NOINDEX=1 (set by the workflow, not inferred from the base).
export function isNoindex(env = process.env) {
  return env.SITE_NOINDEX === '1';
}

export const SITE_NAME = 'Brood War Archive';
export const SHARE_IMAGE = { path: 'og.png', width: 1200, height: 630, alt: 'Brood War Archive: every pro StarCraft: Brood War broadcast match, with the best copy of each game.' };
export const SITE_DESCRIPTION = 'A link index of professional StarCraft: Brood War broadcasts: every event, match and game, with the best available copy of each and where to watch it.';

// Absolute URL for a site path ("og.png", "events/") from the configured origin + base.
export function absoluteUrl(site, baseUrl, path = '') {
  return new URL(`${baseUrl.replace(/\/?$/, '/')}${path}`, site).href;
}

// Description by page section. Never mentions scores or winners (a results-hiding toggle is coming).
export function describePage(pathname, baseUrl, title) {
  const rel = pathname.slice(baseUrl.length - 1).replace(/^\/|\/$/g, '');
  const [section, id] = rel.split('/');
  if (!rel) return SITE_DESCRIPTION;
  const bySection = {
    events: id ? `${title}: every recorded match and game, with the best available copy of each and where to watch it.` : 'Every pro StarCraft: Brood War event in the archive, filterable by tier, kind, year and series.',
    series: `${title}: all seasons and events in the series, with recorded matches and watchable copies.`,
    players: id ? `${title}: matches, opponents and maps in the Brood War Archive, with a watchable copy of each game.` : 'Every pro StarCraft: Brood War player in the archive.',
    maps: id ? `${title}: where this map was played, and the matches and games on it.` : 'Every StarCraft: Brood War map in the archive.',
    matches: `${title}: game by game, with the best available copy of each game and where to watch it.`,
    items: `${title}: a related item from the Brood War Archive, linked to the events, players and matches it covers.`,
    find: 'Search the archive by player, map or event to find a game and its best copy.',
    'help-wanted': 'Games with no copy or only a poor one, and how to help fill the gaps.',
  };
  return bySection[section] ?? SITE_DESCRIPTION;
}

// Titles are data. Drop any "(...)" or ", ..." piece that looks like a result or a part range ("3-1", "parts 1-2")
// so no head tag can leak a score once results hiding exists.
const RESULTISH = /\d\s*[-\u2013]\s*\d|\bwon\b|\bwins?\b|\bdefeat/i;
export function resultSafe(text) {
  const kept = text.replace(/\s*\([^)]*\)/g, (m) => (RESULTISH.test(m) ? '' : m)).split(', ').filter((part) => !RESULTISH.test(part));
  return kept.join(', ') || 'Brood War Archive';
}
