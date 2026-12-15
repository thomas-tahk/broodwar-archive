/** Display order of a match's two sides that never depends on the result: case-insensitive by name, then id.
 *  Returns the indexes [i, j] into match.players. The catalog's own order is untouched (it often lists the winner first). */
export function sideIndexes(playerIds, nameOf) {
  const key = (i) => `${(nameOf(playerIds[i]) ?? 'Unknown').toLowerCase()}\u0000${playerIds[i] ?? ''}`;
  return [0, 1].sort((i, j) => key(i).localeCompare(key(j)));
}

const swapScore = (score) => (score && /^\d+-\d+$/.test(score) ? score.split('-').reverse().join('-') : score);

/** The match with its sides in display order: players, every game's races and an N-N score move together; winners are ids so they stay put. */
export function inDisplayOrder(match, nameOf) {
  const order = sideIndexes(match.players, nameOf);
  if (order[0] === 0) return match;
  return {
    ...match,
    players: order.map((i) => match.players[i]),
    score: swapScore(match.score),
    games: match.games.map((g) => (g.races ? { ...g, races: order.map((i) => g.races[i] ?? null) } : g)),
  };
}
