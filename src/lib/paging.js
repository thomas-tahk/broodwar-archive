// Page sizes and pager math. Pure. Sized so a full-catalog page stays far under the 500 KB HTML budget (tools/bench/limits.json).
export const PAGE_SIZE = { games: 100, matches: 100, players: 300, help: 100, years: 300 };

/** Pager entries for `current` of `last` (1-based): page numbers, with 'gap' where a run is skipped. First, last and 2 either side of current. */
export function pagerEntries(current, last) {
  const keep = new Set([1, last]);
  for (let n = current - 2; n <= current + 2; n++) if (n >= 1 && n <= last) keep.add(n);
  const nums = [...keep].sort((a, b) => a - b);
  return nums.flatMap((n, i) => (i > 0 && n - nums[i - 1] > 1 ? ['gap', n] : [n]));
}

/** "101–200 of 3,000" for a page of a list. */
export function rangeText(current, size, total) {
  const from = (current - 1) * size + 1;
  return `${from.toLocaleString('en-US')}–${Math.min(total, current * size).toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`;
}

/** URL path of page n under a base path that ends in "/": page 1 is the base itself, page 2 is "<base>2/". */
export const pagePath = (base, n) => (n === 1 ? base : `${base}${n}/`);
