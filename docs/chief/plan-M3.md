# Plan — publishable archive (M3 → M5)

Source: spec §1 "Owner direction 2026-12-12"; research `docs/chief/research/m3-*.md`.
Branch: `m3-shape` (off `main`). Bones, not content: no bulk import in any milestone.

## Milestones

| # | Name | Done-gate (one transaction he performs) |
|---|---|---|
| **M3** | Publishable site | On my phone I open a shared match link (the link preview shows a title and image), the home page tells me in one screen what this is and how much is covered, I search "BoxeR", open game 4 of a match and it starts on game 4, I tap "Hide results" and scores disappear on every page and stay hidden after reload. |
| M4 | The archive holds the files | One real game plays from the archive's own storage; after I delete its YouTube link from the catalog, the match page still plays it (and a private master + backup exist, checksums match). Needs him: open Cloudflare R2 + Backblaze B2 accounts (pay-as-you-go, ~$0 until files land). |
| M5 | Contributor uploads | Threat model + moderation design he approves, then: a non-maintainer uploads a broadcast file through the site; it waits in quarantine; a maintainer approves it and it plays. |
| later | Restoration pipeline (spec §7), identity claims, era/history pages | — |

Split rationale: M3 is all site work with no new accounts or cost; M4 brings storage and money; M5 brings untrusted files and security. Each lands something he can open.

## M3 issues (v2 — after Codex + Fable cross-check)

Specialists: `frontend-engineer` screens, `backend-engineer` build/deploy/tools, `qa-engineer` verify + done-gate. Every Playwright check an issue writes is committed under `test/e2e/` and run in CI (`ci.yml`), so later waves can't silently regress earlier ones.

**File ownership** (one owner per shared file per wave): `Base.astro` head = #9, header = #7, footer = #6 (serialized 9 → 7 → 6); `GameList.astro` + match page = #8a then #8b then #7; home = #5 then #6.

| # | Issue | Intent (true afterwards) | Done check | Blocked by | Specialist |
|---|---|---|---|---|---|
| 1 | Verify skill + feature map + e2e in CI | `.claude/skills/verify/` builds, serves `dist/` under any base, drives pages with Playwright at 375/1440; `docs/feature-map.md`; Playwright actually installs; `test/e2e/` runner wired into CI. | Skill run on `main`: screenshots of home/event/match/player/map/find, 0 console errors; CI runs e2e | — | qa-engineer |
| 2 | Scale bench | `npm run bench:scale` (generator in `tools/bench/`) builds the synthetic full catalog and fails on: any HTML page > 500 KB, Find payload > 1.5 MB gzipped *initial load*, file count > the chosen host's cap (from #4), build > 5 min. Manual + weekly, not per-PR CI. | Fails on today's `main`, listing help-wanted, players index, hot player/map pages, Find JSON | — | backend-engineer |
| 3 | Deploy that scales | Production deploys via an artifact (no ever-growing gh-pages history). Branch previews: pruned when the branch is deleted or its PR closes; a preview is skipped with a visible notice when it would push the site past 900 MB. `test/deploy.test.js` updated. | One real deploy of `main` succeeds; deleting a test branch removes its preview; guard unit-tested at full-catalog size | — | backend-engineer |
| 4 | Host decision doc + portable build | First `docs/hosting.md`: verified free/pay-as-you-go limits (Cloudflare Pages/Workers file caps vs our 28k pages at full size, GitHub Pages, Netlify, Vercel), recommendation, his cutover steps. Then `site` + base fully env-driven (no hard-coded origin); previews get `noindex`; build for the recommended host's deploy, no-op until secrets exist. | Builds at `/`, `/broodwar-archive/`, `/broodwar-archive/<branch>/`: crawl 0 broken links, every canonical/sitemap/og URL uses the configured origin | — | backend-engineer |
| 5 | Paginate everything big | Under bench limits at full size: players index, player/map pages (games grouped by event, paged), event pages with huge match counts, help-wanted (paged per event, each match listed once, "complete" chip only when no gaps), home timeline (capped per year + "more"). Every record still reachable by links (crawler proves it). | #2 HTML checks pass; crawl reaches every match page | 2 | frontend-engineer |
| 6 | Front door | Home: one-screen statement of what the archive is, search box sending `?q=` to Find, computed coverage numbers. About + "How grades work" pages, footer links. README, footer, CONTRIBUTING and spec §2/§6/§11 updated to the 2026-12-12 policy (archive keeps its own copies). | e2e: at 375 the sentence, search and coverage are above the fold; typing "BoxeR" + enter lands on Find with results; footer links on every page | 5, 9, 7 (Base footer last) | frontend-engineer |
| 7 | Results toggle | Results shown by default; obvious header switch "Hide results", remembered, applied before first paint. Hides scores, winners, "won by", Win/Loss, winner highlight colours, bracket results, Find rows (client-rendered), on every page type incl. map/series/item. Featured blurbs get an optional spoiler-free `blurb_safe` field (schema + validator); without it the blurb hides. Titles/meta/OG never contain results. | e2e: toggle on → none of score text, `.win` class, "won by", W/L on home/event/match/player/map/series/find; reload → hidden with no flash (checked at first paint); off → back | 8b, 9 | frontend-engineer |
| 8a | Game deep links | `#game-N` links from player, map, event gap grid, Find and up-next all open that game; "▶ 2 videos" wording fixed. | e2e: from each of the 4 sources, game 4 link → game 4 active + its video source selected | 1 | frontend-engineer |
| 8b | Match page: player first | Video on top, rundown beside/below, "up next" (next game, then next match); one Player component with source adapters (YouTube facade now, file in M4); copy switcher; states for external-only, archive.org, no copy, lost. | e2e: mobile match page < 500 KB before tap; tap loads that game's chosen copy at its segment start; copy switch changes source; each empty state renders designed text | 8a | frontend-engineer |
| 9 | Share + search basics | Title + description per page, OG/Twitter tags with an absolute 1200×630 PNG share image, favicon set, sitemap, robots at the real domain root (preview noindex), canonical URLs, designed 404. | Build check on every page; og:image fetched and 1200×630; `/nope/` renders 404; a real unfurl check against the deployed URL (opengraph debugger or curl of tags) | 4 | frontend-engineer |
| 10a | Layout + a11y fixes | Players-index stagger, "Add a copy" overlapping the legend, 3.5k-px mobile gap grid, uppercase erasing IDs (BoxeR), "Unknown" printed as data, `lang="ko"` on Hangul, skip link, input/filter/placeholder contrast ≥ 3:1 / 4.5:1, terms consistent. | e2e screenshots of each spot at 375/1440; `impeccable detect` clean; contrast check | 5, 6, 7, 8b | frontend-engineer |
| 10b | Speed | Self-hosted subset fonts (no render-blocking Google fonts), YouTube never loaded before tap, home < 300 KB on mobile. | Lighthouse/size check on home + match at 375 | 8b | frontend-engineer |
| 11 | Close M2's done-gate | One test submission on `main` opens a PR with green CI; test issue + PR closed after. | PR URL with passing check | — | (chief) |

Waves: **1** = 1, 2, 3, 4, 11 · **2** = 5, 8a, 9 · **3** = 8b, then 7, then 6 · **4** = 10a, 10b · then one real deploy of the milestone branch, milestone QA (gate on phone width against the deployed preview), three reviews.

Find at full size: initial payload must pass #2's 1.5 MB gzip budget. If it doesn't after #5, sharding the index by year or Pagefind becomes issue 12 in this milestone (`src/lib/search.js` is the swap point); per-match OG images stay deferred.

## M4/M5 detail carried from research (so they aren't lost)
- M4: one YAML per media file (`catalog/media/<sha256>.yaml`: role master/access/audio, derived_from, bytes, duration, codecs, segments, `mirrors[]` with host/locator/public/status/checked_at, `rights`), host-independent keys `sha256/<aa>/<hash>.<ext>`; reusable maintainer ingest CLI (fetch → hash → probe → master to B2 + local drive, access copy to R2); link checker that marks official copies dead and switches the player to the archive copy automatically (gate exercises this, not a manual delete); backup restore drill; confirm Cloudflare's terms for video on R2 before relying on it; validator rejects a public mirror unless `rights` allow it.
- M5: threat model first (malware in files, non-broadcast uploads, size abuse, CSAM/illegal content handling, DMCA agent registered before launch); negative checks: unapproved/rejected files never publicly fetchable, unauthorized publish fails, size/rate limits hold.

## Cross-check
Codex (`codex exec`, read-only) and Fable reviewed v1; both folded in above. Rejected:
- Codex "M4 must be designed now in full" — detail recorded above; M4 gets its own plan after M3.
- Fable "build Cloudflare workflow later" — kept, but #4 now decides the host *before* building its deploy.
- Running `bench:scale` on every PR — too slow (~2 min, 2.3 GB RAM); weekly + manual instead.
