# M3 scale test: where the architecture breaks

Date 2026-12-10. Machine: macOS (Apple silicon), Node 26, Astro 7.4.4. Nothing in the repo changed; generator and logs live in the scratch dir.

## Method

Throwaway generator clones the existing catalog (templates: real 2001 SKY OSL matches, events, items) with new ids on top of the real 1x data. Skewed player/map popularity (cube-law, so a few hot players and maps, like real life). Every synthetic catalog passes `npm run validate`. Built with `CATALOG_DIR=<dir> /usr/bin/time -l npm run build` (includes the prebuild validate).

| | 1x (real) | 10x | Full |
|---|---|---|---|
| Matches | 51 | 2,051 | 20,051 |
| Games | 64 | ~5,060 | ~50,060 |
| Copies | 108 | ~10,100 | ~100,100 |
| Players / maps / events / items | 17 / 8 / 4 / 3 | 217 / 48 / 34 / 503 | 2,017 / 408 / 304 / 5,003 |
| YAML files | 87 | 2,857 | 27,787 |
| YAML bytes | n/a (small) | 7.6 MB | 74.9 MB |

Caveat: clones repeat text, so gzip ratios are optimistic. Real titles/notes are unique; expect real gz sizes ~2-3x the synthetic ones. HTML byte counts are structural and close to real (real titles run longer, so maybe +30%).

## Measurements

| Metric | 1x | 10x | Full |
|---|---|---|---|
| `npm run validate` | 0.2 s | 1.4 s | 13 s (10 s CPU) |
| `npm run build` wall (incl. validate) | 2.7 s | 5.6 s | **97 s** |
| Build peak RSS | 353 MB | 628 MB | **2.28 GB** |
| Pages built | 92 | 2,862 | 27,792 |
| dist file count | 95 | 2,865 | **27,795** |
| dist bytes | 0.85 MB | 48.6 MB | **486 MB** |
| `find/records.json` raw | 35.5 KB | 2.95 MB | **29.4 MB** |
| `find/records.json` gzip | 3.7 KB | 173 KB | 1.97 MB (real est. 4-6 MB) |
| Find: parse JSON + build index (Node, desktop) | n/a | 26 ms | 225 ms, heap 121 MB |
| Find: one query | n/a | 1-6 ms | 9-40 ms |
| HTML pages > 500 KB | 0 | 3 | **10** |

Hot spots at full size (HTML bytes):

| Page | 1x | 10x | Full | Cause |
|---|---|---|---|---|
| `/help-wanted/` | 13.8 KB | 1.58 MB | **15.7 MB** | one row per gap in the whole catalog (my clones all have null score/format, so gap rate is high; real rate unknown but it is O(gaps)) |
| `/players/<hot>/` | small | 736 KB | **3.45 MB** | lists every game of the player (hot player ~3k games) |
| `/maps/<hot>/` | small | 644 KB | **3.12 MB** | lists every game on the map |
| `/` (home) | 4.9 KB | 100 KB | **953 KB** | timeline lists every event and every item (5k items) |
| `/players/` | 5.9 KB | 57 KB | 517 KB | one row per player (2k) |
| `/events/` | | | 172 KB | fine |
| `/events/<id>/`, `/matches/.../` | | | 112 KB / 17 KB | fine (avg ~66 matches/event; a 1,000-match event would be ~1.7 MB) |

Build-time code costs (full catalog, Node, isolated):

| Step | Time | Note |
|---|---|---|
| Parse all YAML (`loadCatalog`) | 12 s | done by each module that loads it (`src/lib/catalog.js`, `records.json.js`, `home.js` via catalog) so effectively 2x+ per build |
| `gamesOfPlayer` for all 2,017 players | 5.9 s | scans all matches per player: O(players x matches) |
| `gamesOnMap` for all 408 maps | 2.2 s | same pattern |
| `matchesOf` for all 304 events | 0.06 s | fine |

## Hosting limits (official docs)

| Host | Limit | Full (486 MB, 27.8k files) | Source |
|---|---|---|---|
| GitHub Pages | published site <= 1 GB (hard); source repo 1 GB recommended; 100 GB/mo bandwidth (soft); deploy times out at 10 min; 10 builds/h soft (not for Actions workflows) | One copy fits (49%). **Two copies do not** (see below) | https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits |
| Cloudflare Pages | **20,000 files** free (up to 100,000 on paid, needs wrangler v4 setting); 25 MiB per file; 20 min build; 500 builds/mo free | **Over the free file cap** (27.8k) | https://developers.cloudflare.com/pages/platform/limits/ |
| Netlify | No documented file-count cap per deploy; 54,000 files per directory (support answer, search result, not a docs page I could fetch); ~10 MB per file recommended; credit-based bandwidth (1 GB = 20 credits, free plan 300 credits/mo = ~15 GB) | Fits; 15 GB/mo free bandwidth is the tightest | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/ ; limits themselves unverified in official docs |
| Vercel (static) | 45 min build; no upper limit on output files (slower past ~100k); Hobby 100 MB / Pro 1 GB static upload via CLI source; 15,000 source-file CLI limit (use `--archive=tgz`); 100 deployments/day Hobby | Git-based deploy fits; CLI upload of `dist` would hit the Hobby 100 MB cap | https://vercel.com/docs/limits |

## Breaking points

| # | What breaks | At roughly | Evidence | Verdict |
|---|---|---|---|---|
| 1 | **Branch previews via gh-pages.** `pages.yml` + `tools/deploy_pages.sh` copy each branch's whole `dist/` into `gh-pages/<branch>/`. The published site is the sum of all branches. | 2 full copies = ~970 MB, 3 copies exceed the 1 GB cap. At 10x (49 MB) it needs ~20 live branches | `.github/workflows/pages.yml`, `tools/deploy_pages.sh` | **Must change before import.** Previews need an expiry/cleanup, or stop deploying every branch (use Actions artifact deploy for main + PR preview only for labelled PRs) |
| 2 | **gh-pages git history.** Every push to any branch commits up to ~28k changed files (HTML embeds all list pages) to a branch that keeps history. Repo grows by hundreds of MB compressed over time; the push of a 486 MB tree is slow. | A few dozen pushes | deploy script commits to gh-pages | **Must change.** Switch to `actions/deploy-pages` (artifact, no history) |
| 3 | **Cloudflare free file cap (20k).** Only matters if the host moves. | ~12k matches (pages = matches + ~7.8k other) | CF docs | Fine on GH Pages; **blocks a CF free-tier move** unless pages shrink (see fix: group match pages) |
| 4 | **Giant list pages**: hot player 3.5 MB, hot map 3.1 MB, help-wanted 15.7 MB, home 953 KB. Mobile parse/render hurts; Lighthouse fails. | Player/map: ~1k games (~1.2 MB). help-wanted: ~1k gaps. Home: ~1k items | measurements above | **Must change before import** for help-wanted and player/map pages; home timeline should cap/collapse |
| 5 | **Find index** is one 29 MB JSON (2 MB gz synthetic, est. 4-6 MB real) fetched whole, parsed on main thread, 121 MB heap, 225 ms desktop (mobile ~1-2 s). Records contain full text fields per game. | Comfortable to ~10k games (~6 MB raw / 0.4 MB gz). Painful past ~25k games | bench in this doc | **Fine to ~20k games; must change before the full 50k.** `src/lib/search.js` is already the swap seam |
| 6 | **Build memory**: 2.28 GB RSS, grows linearly (everything held in one Node heap) | ~3-4x current full would approach GH runner's 7 GB; Node default heap limit may bite earlier | `/usr/bin/time -l` | Fine to 20k matches; watch it |
| 7 | **Build time**: 97 s at full; 10-min Pages timeout not at risk. Quadratic loops (`gamesGroupedByEvent` per player/map, `resolveRef` linear scans) and 2x YAML parse. | 200k matches before 10 min; no urgency | measurements | Fine to 20k; cheap wins listed below |
| 8 | **Validate time** 13 s, linear. | | | Fine |
| 9 | **Repo**: 27.8k YAML files, 75 MB (real est. 100-150 MB). `matches/<event>/` ok (~66 files/dir avg). Git checkout, GitHub UI dir listing (truncated >1k files), `fetch-depth: 0` clones (needed for `addedDates`) grow. PR diffs stay small. | | | Fine to 20k. Largest single event dir should stay < 1k files |
| 10 | **Home "latest additions"** runs `git log --name-only` over all history for `catalog/items`. Fine now; cost grows with history length, and gh-pages is not involved. | thousands of commits | `src/lib/gitDates.js` | Fine; precompute if history gets large |

## Fixes, ranked

Must change before content import:

1. Previews: stop publishing every branch into the production gh-pages tree. Use `actions/deploy-pages` for main (artifact, no git history, 1 GB cap applies to one site) and expire or limit previews.
2. Player and map pages: paginate games, or show the newest ~100 games plus a link, or render a per-event summary table (one row per event with game count) that expands lazily. Target < 500 KB.
3. `/help-wanted/`: cap each gap section at N rows and filter by event/tier; or ship as a JSON the page renders client-side; or one page per gap type per tier.
4. Home timeline: collapse items per year (count + link) rather than listing 5k chips.

Must change before the full 50k games (fine to ~20k games):

5. Find index: shard by year or league (`records-<year>.json`) and load on facet use, or switch to Pagefind (static, chunked, ~100 KB per query). Drop fields the UI doesn't need from each record (`aka`, `names` duplicate player data; ids/urls could be derived). Keep `search.js` interface as the seam.

Cheap, do when convenient:

6. Load the catalog once (single module cache shared by `catalog.js`, `records.json.js`, `home.js`); index matches by player/map/event once instead of rescanning (saves ~8 s + one 12 s parse).
7. If Cloudflare free is ever wanted: render one page per event (all matches inline, anchors per match) instead of one per match; drops 20k files to ~8k. Costs bigger event pages (112 KB avg here, big events several MB) so paginate by stage.
8. SQLite build artifact and incremental builds: not needed. 97 s is well under every limit; revisit only if build exceeds ~5 min or memory > 4 GB.

## Still mocked / unknown

- All synthetic data is cloned from 2001 OSL templates: same title lengths, dense copies (2/game), every game has a map. Real catalog has more nulls, more `lost` games, more varied copies; gap rate for `/help-wanted/` is a guess (clones have null score/format so it is probably higher than real).
- gzip sizes are optimistic (repetitive text).
- Home "latest additions" ran with `CATALOG_DIR` outside git, so its git-log cost at scale was not measured.
- Search timings are Node on desktop, not a phone.
- Netlify file limits come from a search summary, not an official docs page I could open.
- I did not push to GitHub Pages; limit #1 and #2 are derived from the workflow/script and docs, not observed.
