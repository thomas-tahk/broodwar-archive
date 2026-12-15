// Page sizes and pager math. Pure. Sized so a full-catalog page stays far under the 500 KB HTML budget (tools/bench/limits.json).
export const PAGE_SIZE = { games: 100, matches: 100, players: 300, help: 100, years: 300 };

/** Pager entries for `current` of `last` (1-based): page numbers, with 'gap' where a run is skipped. First, last and 2 either side of current. */
export function pagerEntries(current, last) {
  const keep = new Set([1, last]);
  for (let n = current - 2; n <= current + 2; n++) if (n >= 1 && n <= last) keep.add(n);
  const nums = [...keep].sort((a, b) => a - b);
  return nums.flatMap((n, i) => (i > 0 && n - nums[i - 1] > 1 ? ['gap', n] : [n]));
}

/** "101–200 of 3,000" for a page of a list; "101–200" when the total is already shown nearby. */
export function rangeText(current, size, total, { withTotal = true } = {}) {
  const n = (x) => x.toLocaleString('en-US');
  const range = `${n((current - 1) * size + 1)}–${n(Math.min(total, current * size))}`;
  return withTotal ? `${range} of ${n(total)}` : range;
}

/** "games 101–200 of 3,000", or "game 101 of 101" for a one-item page (noun first, so it reads after "Showing"). */
export function showingText(one, many, current, size, total, { withTotal = true } = {}) {
  const first = (current - 1) * size + 1;
  if (first < Math.min(total, current * size)) return `${many} ${rangeText(current, size, total, { withTotal })}`;
  return `${one} ${first.toLocaleString('en-US')}${withTotal ? ` of ${total.toLocaleString('en-US')}` : ''}`;
}

/** URL path of page n under a base path that ends in "/": page 1 is the base itself, page 2 is "<base>2/". */
export const pagePath = (base, n) => (n === 1 ? base : `${base}${n}/`);

/** Document title of a paged page: the bare name on page 1, "<name> · page 2" after. `page` is Astro's paginate() page. */
export const pageTitle = (name, page) => (page.currentPage > 1 ? `${name} · page ${page.currentPage}` : name);
