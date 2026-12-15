# Feature map

Features as a user names them, where they live in `src/`, and the e2e spec that covers them. Update when a feature is added or moved.

| Feature (user words) | URL | Code | Covered by |
|---|---|---|---|
| Home / front page: league menu, featured, browse by year, latest additions | `/` | `src/pages/index.astro`, `src/lib/home.js`, `homeLogic.js` | `screens`, `shoot` |
| Events list with tier / kind / year filters, back-button state | `/events/` | `src/pages/events/index.astro` | `events` (fixture) |
| An event (season): stage tabs, match rows, gap grid, "What's missing" panel | `/events/<id>/` | `src/pages/events/[id]/[...page].astro`, `components/Pager.astro`, `components/Season.astro`, `GapGrid.astro`, `MissingPanel.astro`, `MatchRow.astro` | `screens`, `shoot` |
| A league / series page | `/series/<id>/` | `src/pages/series/[id].astro` | `events` |
| A match: hero, game tabs, video embed, copy switcher, sources | `/matches/<event>/<match>/` | `src/pages/matches/[event]/[id].astro`, `MatchHero.astro`, `GameList.astro`, `Sources.astro`, `QualityLegend.astro`, `GradeBadge.astro` | `screens`, `shoot` |
| Players index (paged A to Z) and a player page (games grouped by event, paged, items) | `/players/`, `/players/2/`, `/players/<id>/`, `/players/<id>/2/` | `src/pages/players/[...page].astro`, `players/[id]/[...page].astro`, `Race.astro`, `Pager.astro` | `screens`, `items`, `shoot`, `paging` |
| Maps index and a map page (games grouped by event, paged) | `/maps/`, `/maps/<id>/`, `/maps/<id>/2/` | `src/pages/maps/index.astro`, `maps/[id]/[...page].astro`, `Pager.astro` | `screens`, `shoot` |
| Items (interviews, articles) | `/items/<id>/` | `src/pages/items/[id].astro`, `ItemList.astro` | `items` |
| Find a game: text search, league/year/map/matchup chips, shareable URL | `/find/` | `src/pages/find/index.astro`, `find/manifest.json.js`, `find/shards/[key].json.js`, `src/lib/search.js` | `screens`, `find`, `shoot`. Index choice (year shards, not Pagefind): see the comment in `src/lib/search.js`. |
| Help wanted: totals, then one row per event; an event's page lists its matches with gaps (each once, paged) with submit links; "Complete" chip only when an event has no gaps | `/help-wanted/`, `/help-wanted/<event>/`, `/help-wanted/<event>/2/` | `src/pages/help-wanted/index.astro`, `help-wanted/[event]/[...page].astro`, `components/HelpRow.astro`, `src/lib/help.js` | `paging`, `npm test` |
| Year page: everything the home timeline trims for a year (built only for years home links to "See all") | `/years/<year>/`, `/years/<year>/2/` | `src/pages/years/[year]/[...page].astro`, `src/lib/home.js` (`capYear`) | `paging` (pageable catalog) |
| Paging (every long list): plain Previous / numbers / Next links, no script; page sizes in `src/lib/paging.js` (`PAGE_SIZE`); every match page reachable from home (`tools/crawl-links.mjs` `matchReach`) | page 1 unsuffixed, page n at `<url>/<n>/` | `components/Pager.astro`, `src/lib/paging.js` | `paging`, `npm run bench:scale` |
| Site chrome: nav, footer, fonts, base-path links | every page | `src/layouts/Base.astro`, `src/styles/site.css`, `catalog.js` `href()` | `shoot` (any base) |
| Hide results switch (header, remembered in localStorage, applied before first paint via `html.hide-results`; hooks `.res`, `.nores`, `.win`; featured `blurb_safe`) | every page | `src/layouts/Base.astro`, `src/styles/site.css`, `MatchRow/MatchHero/GameList.astro`, `find/index.astro` | `results` |
| Submit a record (issue templates) | GitHub, not the site | `tools/submit/` | `npm test` |
