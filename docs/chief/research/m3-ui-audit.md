# M3 UI/UX audit — live site, 2026-12-10

Scope: https://thomas-tahk.github.io/broodwar-archive/ at 375x812 (`-m`) and 1440x900 (`-d`). Screenshots: `/private/tmp/claude-501/-Users-tnt-Projects-broodwar-archive/1c7eba90-5c09-4e9f-95c1-99dadccd25ee/scratchpad/audit/<page>-<m|d>[-fold].png` (scratchpad, not durable).
Verdict: the look is committed (OSL scoreboard metaphor, saturated, rubric #1/#3 pass; `impeccable detect` 0 findings; no horizontal scroll at 375 anywhere). It reads as a strong prototype, not yet a trusted archive: it spoils every result, drops people on the wrong game, and nothing is built for 10k+ records.

## Structural / IA (ranked)

1. **Spoils every result.** Hero shows 3-2 and the winner in yellow; game tabs say "won by GARIMTO"; event rows show 1-0 + winner colour; featured blurbs ("GARIMTO beat BoxeR 3-2"); player rows say Win/Loss. A VOD archive's main job ("watch the final") is ruined before play. Evidence: match-d.png, event-d.png, home-d.png, player-d.png.
   Fix: spoiler-safe by default. One site-wide "Show results" toggle (localStorage), scores/winners/blurbs hidden until on, tabs show "Game 1 · Incubus" only.
2. **Game links land on Game 1.** Player, map and event gap-grid rows link to `matches/2001-sky-osl/final/` with no `#game-N`; clicking "Game 4" opens Game 1. Find already does it right. Evidence: player-d.png, map-d.png, event-d.png (gap tiles).
   Fix: every game-level link gets `#game-N`; add an e2e check.
3. **Nothing scales.** Every list renders everything. Player page = flat per-game rows (BoxeR 20; Flash-scale players would be 1000+). Find renders all 67 results (find-d 6.8k px, find-m 10.4k px). `records.json` = 35 KB / 67 records ≈ 530 B/record, about 2x the m2-static-search estimate, so ~15 MB at 30k games.
   Fix: player pages grouped by match/event with a W-L summary and year tabs; paginated results ("50 of 1,240"); move Find to Pagefind or year/league shards before the catalog passes ~2k games.
4. **No front door or identity.** Home has no "what is this / why trust it" sentence, no search box, no coverage numbers, and no About/methodology page explaining grades, sources or who runs it. The footer says "No video is hosted here" (will become false). Empty states say "see the contributing guide in the footer", but no such link exists. Evidence: home-d.png, match-d.png (Items 0).
   Fix: home hero with search + coverage ("4 events · 64 games · 83% with a good copy"); About + "How grades work" pages; footer links to them; fix the empty-state copy.
5. **SEO/share basics absent.** No meta description, OG/Twitter tags, canonical, favicon, sitemap, robots.txt; 404 is GitHub's white default (notfound-m.png, which also scrolls sideways at 375). Shared match links will unfurl as bare titles.
   Fix: `@astrojs/sitemap`, per-page description, a generated OG scoreboard card per match/event, favicon, `src/pages/404.astro` in the site's look.
6. **Match page priorities.** Video and copy switcher are good, but Sources takes about half the page as raw URLs (9 links, match-d.png); the quality legend repeats on every page; "▶ 2 videos" on event rows counts copies of one game and reads like two games (crop-event-m-rows.png).
   Fix: collapse Sources/provenance into a `<details>`, link grades to the "How grades work" page instead of repeating the legend, relabel as "2 copies".
   Hosted-video readiness: the match page is already the player page. Plan now for a self-hosted `<video>` source in the same copy switcher (grade, resolution, size, commentary language), chapter/timestamp support for full-broadcast uploads, and an audio-only copy type.
7. **Help wanted duplicates and detaches.** The same match appears in up to 3 sections (Eugene vs St.Eagle: "no known copy" and "missing date"); every button sits on its own line under its row (help-d.png).
   Fix: one row per record, its gaps as chips, button inline at the right; group by event.
8. **Terms drift.** "49 matches recorded" (events), "53 of 58 catalogued games" and "Expected games: 58" (event), "Games 64" (Find type facet). A "COMPLETE" chip sits on an event that has 5 gaps. "Organizer: Unknown" / "Version: Unknown" show as data.
   Fix: fix one vocabulary (event > match > game > copy), rename "complete" to "results complete", hide unknown fields instead of printing "Unknown".

## Polish (ranked)

9. **Uppercase destroys player IDs.** BoxeR→BOXER, YellOw→YELLOW, GARIMTO vs Grrrr… on hero, rows, player h1 and help rows. In BW, ID casing is identity. Map/player game rows use the real casing, so it's inconsistent too. Evidence: player-d.png h1 vs its own rows.
   Fix: no `text-transform` on names (`.sb`, `.hero .pl`, player h1); keep caps for chrome only.
10. **Players index layout bug.** Race badge + name stagger row to row; the H_LOVE_WIII badge pokes outside the panel (players-d-fold.png). Cause: reuses `.sb` (3-col scoreboard grid) with one child, so `:last-child` right-aligns it in a `1fr` column.
    Fix: own `.pname` flex class.
11. **"Add a copy" overlaps the legend** under the gap grid (crop-event-legend.png).
12. **Flat hierarchy.** Every surface is the same navy panel with an orange left border (cards, events, players, rows, help), so no screen has a focal point (rubric #4). Home "Browse by year" renders 2001 events as huge gradient bars but other years as chips (home-d.png). Mobile gap view is 58 tall tiles, about 3.5k px (event-m.png).
    Fix: reserve orange/hero treatment for one focal item per page; same chip style for every year; mobile gap grid as compact colour-coded letter cells with tap-for-detail.
13. **Performance.** Google Fonts CSS is 193 KB render-blocking, 70% of home's 274 KB (Noto Sans KR unicode-range CSS). The match page pulls the 4.5 MB YouTube player on load on mobile.
    Fix: self-host subset fonts (Fontsource, `font-display: swap`); lite-YouTube facade (thumbnail + click to load).
14. **Accessibility.** No skip link. Input/select/filter borders `--line` #2a45b8 are 2.28:1 on bg (<3:1, WCAG 1.4.11). The search placeholder uses the browser default grey (~3:1). Hangul names lack `lang="ko"`. Good: visible focus ring, landmarks, `role=status` counts, 44px targets.
    Fix: skip link; borders ≥ #4d6ae0; style `::placeholder` ≥ 4.5:1; wrap hangul in `lang="ko"`.
15. **Events index.** Order is 2002 then 2001 (inconsistent with the year-desc home). Cards are tall with lots of dead space (events-d.png). Fix: one sort rule site-wide; compact table rows.
