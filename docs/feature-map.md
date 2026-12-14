# Feature map

Features as a user names them, where they live in `src/`, and the e2e spec that covers them. Update when a feature is added or moved.

| Feature (user words) | URL | Code | Covered by |
|---|---|---|---|
| Home / front page: league menu, featured, browse by year, latest additions | `/` | `src/pages/index.astro`, `src/lib/home.js`, `homeLogic.js` | `screens`, `shoot` |
| Events list with tier / kind / year filters, back-button state | `/events/` | `src/pages/events/index.astro` | `events` (fixture) |
| An event (season): stage tabs, match rows, gap grid, "What's missing" panel | `/events/<id>/` | `src/pages/events/[id].astro`, `components/Season.astro`, `GapGrid.astro`, `MissingPanel.astro`, `MatchRow.astro` | `screens`, `shoot` |
| A league / series page | `/series/<id>/` | `src/pages/series/[id].astro` | `events` |
| A match: hero, game tabs, video embed, copy switcher, sources | `/matches/<event>/<match>/` | `src/pages/matches/[event]/[id].astro`, `MatchHero.astro`, `GameList.astro`, `Sources.astro`, `QualityLegend.astro`, `GradeBadge.astro` | `screens`, `shoot` |
| Players index and a player page (games, items) | `/players/`, `/players/<id>/` | `src/pages/players/`, `Race.astro` | `screens`, `items`, `shoot` |
| Maps index and a map page | `/maps/`, `/maps/<id>/` | `src/pages/maps/` | `screens`, `shoot` |
| Items (interviews, articles) | `/items/<id>/` | `src/pages/items/[id].astro`, `ItemList.astro` | `items` |
| Find a game: text search, league/year/map/matchup chips, shareable URL | `/find/` | `src/pages/find/index.astro`, `find/manifest.json.js`, `find/shards/[key].json.js`, `src/lib/search.js` | `screens`, `find`, `shoot`. Index choice (year shards, not Pagefind): see the comment in `src/lib/search.js`. |
| Help wanted: gaps with submit links | `/help-wanted/` | `src/pages/help-wanted.astro`, `src/lib/help.js` | none yet |
| Site chrome: nav, footer, fonts, base-path links | every page | `src/layouts/Base.astro`, `src/styles/site.css`, `catalog.js` `href()` | `shoot` (any base) |
| Hide results switch (header, remembered in localStorage, applied before first paint via `html.hide-results`; hooks `.res`, `.nores`, `.win`; featured `blurb_safe`) | every page | `src/layouts/Base.astro`, `src/styles/site.css`, `MatchRow/MatchHero/GameList.astro`, `find/index.astro` | `results` |
| Submit a record (issue templates) | GitHub, not the site | `tools/submit/` | `npm test` |
