import { bestGrade, GAP_FREE } from '../../tools/catalog/grades.js';
import { GRADE_WORDS } from './catalog.js';

/** One plain-words sentence per grade letter, my paraphrase of docs/catalog-format.md "Grades" (X is not defined there beyond `lost: true`). Letters and names come from GRADE_WORDS. */
export const GRADE_MEANINGS = {
  A: 'Near the source: almost identical to the original broadcast.',
  B: 'A clean re-encode of the broadcast. Watchable, with no obvious damage.',
  C: 'Degraded but complete: the whole game is there, but the picture is visibly worse.',
  D: 'Partial or badly damaged: part of the game is missing or hard to watch.',
  X: 'Gone: the footage is recorded as no longer existing anywhere we know of.',
};
export const GRADE_LETTERS = Object.keys(GRADE_WORDS);

/** Counts for the home page and the grades page, all derived from the catalog. Good = best grade in GAP_FREE (the gap rule). `goodShare` is a whole percent, or null with no games. */
export function coverage({ events, matches, players }) {
  const games = matches.flatMap((m) => m.games ?? []);
  const byGrade = Object.fromEntries(GRADE_LETTERS.map((l) => [l, 0]));
  let ungraded = 0;
  for (const g of games) {
    const best = bestGrade(g);
    if (best) byGrade[best] += 1; else ungraded += 1;
  }
  const goodGames = GAP_FREE.reduce((sum, l) => sum + byGrade[l], 0);
  return {
    events: events.length, matches: matches.length, games: games.length, players: players.length,
    goodShare: games.length ? Math.round((goodGames / games.length) * 100) : null,
    byGrade, ungraded,
  };
}
