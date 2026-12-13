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

## M3 issues

Specialists: global roles; `frontend-engineer` for screens, `backend-engineer` for build/deploy/tools, `qa-engineer` for verify + done-gate. No new project specialist yet (the site conventions fit in the verify skill + feature map).

| # | Issue | Intent (true afterwards) | Done check | Blocked by | Specialist |
|---|---|---|---|---|---|
| 1 | Verify skill + feature map | `.claude/skills/verify/SKILL.md` builds the site, serves `dist/` under the base path, drives pages with Playwright at 375 and 1440; `docs/feature-map.md` names every feature and where it lives. Fix `npm install` so Playwright is actually present. | Skill run on `main` screenshots home/event/match/player/find with 0 console errors | — | qa-engineer |
| 2 | Scale bench as a check | `npm run bench:scale` generates the synthetic full catalog (20k matches / 50k games / 100k copies) in a temp dir, builds it, and fails if any page > 500 KB, build > 5 min, or file count > a set limit. Generator committed under `tools/bench/`. | Fails on current `main` (help-wanted 15.7 MB), lists offending pages | — | backend-engineer |
| 3 | Deploy that scales | `main` deploys with no history growth; previews of deleted/merged branches are pruned; total Pages size stays < 1 GB with the full synthetic catalog + 2 previews. | Workflow test + dry run script shows gh-pages = 1 commit, only live branch dirs | — | backend-engineer |
| 4 | Host-portable build + independent-host path | Build works at any base path incl. `/` on a custom domain; `docs/hosting.md` compares free/pay-as-you-go hosts (verified limits: Cloudflare Pages/Workers file caps vs our page count, GitHub Pages, Netlify) and gives his 3-step cutover; a Cloudflare deploy workflow ready that no-ops until secrets exist. | `SITE_BASE=/ npm run build` + link crawl 0 broken; workflow skipped without secrets | — | backend-engineer |
| 5 | Paginate the big pages | Player, map, help-wanted pages and home timeline stay small at full size: player/map games grouped by event with collapsed older events or paged lists; help-wanted paged per event; home timeline capped per year with "more". | #2's bench passes (no page > 500 KB) | 2 | frontend-engineer |
| 6 | Front door | Home says in one screen what the archive is, has a search box (goes to Find), and shows computed coverage (events, matches, games with a copy, known lost, gaps). New About + "How grades work" pages; footer links Contribute/About; "No video is hosted here" replaced with wording true for M3 and M4. | Playwright: home at 375 shows sentence + search + coverage above the fold; About/grades pages linked from footer on every page | 1 | frontend-engineer |
| 7 | Results toggle | Results shown by default. One obvious header switch "Hide results" (remembered, no flash on load) hides scores, winners, "won by", bracket results on every page incl. Find and featured blurbs. | Playwright: toggle on → no score text on home/event/match/player/find; reload → still hidden; toggle off → back | 1 | frontend-engineer |
| 8 | Match page: player first | Video at the top, game rundown beside/below it, "up next" (next game, then next match in the event); `#game-N` deep links from player, map, event gap grid and Find open that game; YouTube loads only on tap (facade); player is one component with source adapters (YouTube now, file in M4); copies list condensed under the player; "▶ 2 videos" wording fixed. | Playwright: open `/players/boxer/` → tap a game 4 link → game 4 is the active game; mobile match page loads < 500 KB before tap | 1 | frontend-engineer |
| 9 | Share + search basics | Per-page title + meta description, Open Graph/Twitter tags with a site share image, favicon set, sitemap, robots.txt, canonical URLs, a designed 404 page. | Build output check: every page has title/description/og tags; sitemap lists every page; `/nope/` renders the 404 | 4 | frontend-engineer |
| 10 | Audit fixes (layout, a11y, perf) | The audit's polish list: players-index stagger, "Add a copy" overlapping the legend, 3.5k-px mobile gap grid, uppercase erasing player IDs (BoxeR), help-wanted listing a match 3×, "COMPLETE" on events with gaps, self-hosted subset fonts, skip link, input/filter borders ≥ 3:1. | Playwright screenshots at 375/1440 of each fixed spot + `impeccable detect` clean + contrast check | 1, after 5/6/8 merge (shared CSS) | frontend-engineer |
| 11 | Close M2's done-gate | One test submission on `main` opens a PR with green CI; test issue + PR closed after. | PR URL with passing check | — | (chief) |

Order: wave 1 = 1, 2, 3, 4, 11 · wave 2 = 5, 6, 7, 8, 9 (each in its own files; shared `site.css` edits kept to per-feature blocks) · wave 3 = 10 · then milestone QA + reviews.

Deferred on purpose: search sharding/Pagefind (fine to ~20k games per bench; `src/lib/search.js` is the swap point) · per-match OG images · UI nuance pass he mentioned (after M3 he plays it).

## Cross-check
(filled after Codex + Fable review)
