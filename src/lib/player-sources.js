// Player source adapters (server side). Each adapter claims a copy URL and says how the page plays it.
// M4 adds archive files: push { id: 'file', claims } before the 'external' fallback and register the same
// id in the client adapters in components/Player.astro.
import { embedOf, siteName, host } from './catalog.js';

const ADAPTERS = [
  { id: 'youtube', claims: (u) => ['youtube.com', 'youtu.be'].includes(host(u)) },
  { id: 'archive-org', claims: (u) => host(u) === 'archive.org' },
];

/** { adapter, embed, open, site } for one copy. adapter 'external' = no embed, link out only. */
export function sourceOf(copy) {
  const embed = embedOf(copy.url, copy.segment);
  const claimed = embed && ADAPTERS.find((a) => a.claims(copy.url));
  return { adapter: claimed?.id ?? 'external', embed: claimed ? embed : null, open: copy.url, site: siteName(copy.url) };
}

/** Which designed state a game's player shows first: playable | external | none | lost. */
export function stateOf(game, sources) {
  if (!sources.length) return game.lost ? 'lost' : 'none';
  return sources.some((s) => s.embed) ? 'playable' : 'external';
}
