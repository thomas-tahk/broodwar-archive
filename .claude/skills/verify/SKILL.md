---
name: verify
description: Verify the Brood War Archive static site (Astro, dist/) by building it, serving it under a base path, and driving real pages with Playwright at 375 and 1440 px with screenshots and console-error checks. Use after any change to src/, catalog/ or the build, and before calling a UI task done.
---

# Verify the site

Surface: static site, no server or data dir. Feature list: `docs/feature-map.md`. Specs: `test/e2e/`.

## Launch
Build and serve under any base (`SITE_BASE`, read by `astro.config.mjs`):

    SITE_BASE=/broodwar-archive/ npx astro build        # also /  or  /broodwar-archive/<branch>/
    node test/e2e/serve.cjs --base /broodwar-archive/ --port 4321 &   # note the PID; kill that PID later

Ready = prints `serving on http://127.0.0.1:4321/broodwar-archive/`. Fixture catalog: prefix build with `CATALOG_DIR=test/fixtures/catalog`.
First time on a machine: `npm ci && npm run e2e:install` (Chromium).

## Doctor
`curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4321<base>` is 200, and `dist/` was built with the same `SITE_BASE` (`grep -o 'href="[^"]*"' dist/index.html | head -3` starts with the base). A base mismatch gives 404s on every asset.

## Drive
One command does build + serve + 6 pages x 2 widths (home, event, match, player, map, /find), links discovered by clicking through like a user:

    SITE_BASE=/broodwar-archive/ node .claude/skills/verify/scripts/shoot.cjs --out <dir> [--no-build]

Exit 0 = every page HTTP 200, 0 console/page errors, no horizontal overflow. Screenshots: `<dir>/<page>-<375|1440>.png`. Default dir `verify-out/` (gitignored).
Regression suite: `npm run e2e` (builds real catalog -> `screens`, `items`; fixture catalog -> `events`). `E2E_ONLY=screens` runs one spec. New checks go in `test/e2e/<name>.cjs` and are added to `SUITES` in `test/e2e/run.cjs`; CI runs it after build.

## Evidence
Look at the screenshots (Read the PNGs); a 0-error exit alone is not proof of layout. Proof = the command output plus the PNG paths. Console filter ignores only YouTube's third-party `compute-pressure` warning.

## Cleanup
Kill only the PID you started for serve.cjs. `shoot.cjs` and `run.cjs` serve in-process and stop themselves. Evidence dirs are kept. `dist/` is rebuilt each run (note: `npm run e2e` leaves the fixture build in `dist/`).

## Gaps
The match page shows the player facade (the iframe loads only on click); video playback is not asserted. Only Chromium is driven.
