/** Display order of a match's two sides that never depends on the result: case-insensitive by name, then id.
 *  Returns the indexes [i, j] into match.players. The catalog's own order is untouched (it often lists the winner first). */
export function sideIndexes(playerIds, nameOf) {
  const key = (i) => `${(nameOf(playerIds[i]) ?? 'Unknown').toLowerCase()}\u0000${playerIds[i] ?? ''}`;
  return [0, 1].sort((i, j) => key(i).localeCompare(key(j)));
}

export const orderedSides = (match, nameOf) => sideIndexes(match.players, nameOf).map((i) => match.players[i]);
