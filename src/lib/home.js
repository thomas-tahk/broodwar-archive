import path from 'node:path';
import { events, items, series, featured, resolveRef, href, refHref, labelOf } from './catalog.js';
import { addedDates } from './gitDates.js';
import { itemYear, sortLatest, sortYears, featuredFrom } from './homeLogic.js';

/** Series that have at least one tier-big event, by name. */
export const leagueMenu = () =>
  [...series.values()]
    .filter((s) => events.some((e) => e.series === s.id && e.tier === 'big'))
    .sort((a, b) => a.name.localeCompare(b.name));

export const featuredCards = () =>
  featuredFrom(featured, resolveRef, ({ type, record }) => {
    const link = refHref(type, record);
    return link && { label: labelOf(type, record), href: link };
  });

/** [{ year (number|null), bands: [big events], chips: [...] }], years descending, unknown last. */
export function timeline() {
  const years = new Map();
  const slot = (y) => { if (!years.has(y)) years.set(y, { year: y, bands: [], chips: [] }); return years.get(y); };
  for (const e of events) {
    const entry = { label: e.name, href: href(`events/${e.id}/`), kind: 'event' };
    const y = slot(e.year ?? null);
    (e.tier === 'big' ? y.bands : y.chips).push(entry);
  }
  for (const i of items) slot(itemYear(i, resolveRef)).chips.push({ label: i.title, href: href(`items/${i.id}/`), kind: i.kind });
  return sortYears([...years.values()]);
}

const HOME_CAP = { bands: 6, chips: 12 };
/** A timeline year trimmed for the home page: first few bands and chips, plus `total` and `hidden` counts for the "all" link. */
export function capYear(y) {
  const bands = y.bands.slice(0, HOME_CAP.bands);
  const chips = y.chips.slice(0, HOME_CAP.chips);
  const total = y.bands.length + y.chips.length;
  const nItems = y.chips.filter((c) => c.kind !== 'event').length;
  return { ...y, bands, chips, total, nItems, nEvents: total - nItems, hidden: total - bands.length - chips.length };
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** "14 events and 3 articles and videos" (parts with zero are left out). Takes counts from capYear, or { nEvents, nItems }. */
export function yearCounts({ nEvents, nItems }) {
  return [nEvents > 0 && plural(nEvents, 'event', 'events'), nItems > 0 && plural(nItems, 'article or video', 'articles and videos')].filter(Boolean).join(' and ');
}
/** Page for a year's full list; unknown year is "unknown". */
export const yearHref = (year) => href(`years/${year ?? 'unknown'}/`);

/** { itemId: ISO date the item file was added in git }, one git call. Empty when git history is unavailable. */
export function itemAddedDates() {
  const dir = path.relative(process.cwd(), path.resolve(process.cwd(), process.env.CATALOG_DIR || 'catalog'));
  return addedDates(process.cwd(), path.join(dir, 'items'));
}

/** Newest-added first, items only, max 6. */
export const latestAdditions = () =>
  sortLatest(items, itemAddedDates()).slice(0, 6).map((i) => ({ label: i.title, kind: i.kind, href: href(`items/${i.id}/`) }));
