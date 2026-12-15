// Player source adapters (server side). Each adapter claims a copy URL and says how the page plays it.
// M4 adds archive files: push { id: 'file', claims } before the 'external' fallback and register the same
// id in the client adapters in components/Player.astro.
import { embedOf, siteName } from './catalog.js';

// The adapter is picked from the embed URL embedOf built, so "which hosts play" has one source of truth.
const ADAPTERS = [
  { id: 'youtube', claims: (embed) => embed.hostname === 'www.youtube-nocookie.com' },
  { id: 'archive-org', claims: (embed) => embed.hostname === 'archive.org' },
];

const labelOf = (adapter, site) => (adapter === 'archive-org' ? 'Plays from archive.org' : `Plays from ${site}`);

/** { adapter, embed, open, site, label } for one copy. adapter 'external' = no embed, link out only. */
export function sourceOf(copy) {
  const embed = embedOf(copy.url, copy.segment);
  const adapter = (embed && ADAPTERS.find((a) => a.claims(new URL(embed))))?.id ?? 'external';
  const site = siteName(copy.url);
  return { adapter, embed: adapter === 'external' ? null : embed, open: copy.url, site, label: labelOf(adapter, site) };
}

/** Which designed state a game's player shows first: playable | external | none | lost. */
export function stateOf(game, sources) {
  if (!sources.length) return game.lost ? 'lost' : 'none';
  return sources.some((s) => s.embed) ? 'playable' : 'external';
}
