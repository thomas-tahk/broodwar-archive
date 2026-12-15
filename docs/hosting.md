# Hosting

Checked 2026-12-13. V = page opened and quoted; U = not verified from an official page.

## Size to host

| | Files | Size |
|---|---|---|
| Today's `dist/` (`npm run build`, measured) | 95 | 1.0 MB |
| Full catalog (synthetic, `docs/chief/research/m3-scale.md`) | 27,795 | 486 MB |
| Full, real-data guess (mine, unmeasured) | ~28k | 0.5-0.7 GB (HTML +30% for longer titles) |

Planning numbers: ~28k files, ~0.5-0.7 GB, no video (links and embeds only).

## Limits per host

| Host | Limit | vs full site | Source |
|---|---|---|---|
| Cloudflare Pages | Free 20,000 files/site; paid 100,000 (needs `PAGES_WRANGLER_MAJOR_VERSION=4`); 25 MiB/file; 500 builds/mo free; 20 min build; no bandwidth limit listed (V) | Over free file cap | https://developers.cloudflare.com/pages/platform/limits/ |
| Cloudflare Workers static assets | Files per Worker version: Free 20,000, Paid 100,000 (Wrangler >= 4.34.0); 25 MiB/file (V). Static asset requests "free and unlimited" (V). Paid plan $5/mo minimum (V). Workers Builds free: 3,000 min/mo, 20 min timeout (V; not used, we build in GitHub Actions). Range requests get full 200, not 206 (V) | Fits on Paid ($5/mo); not on Free | https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/ ; https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ |
| GitHub Pages | Site <= 1 GB (hard); 100 GB/mo bandwidth (soft); 10 min deploy timeout; 10 builds/h soft, not for Actions workflows; not for commercial operations (V) | One copy fits; every-branch gh-pages previews do not (see m3-scale #1, #2) | https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits |
| Netlify | Free 300 credits/mo hard limit; 1 GB bandwidth = 20 credits (~15 GB/mo); production deploy = 15 credits; branch/preview deploys unmetered (V). File count and size limits: not on any official page I opened (U) | Probably fits; bandwidth is the tight part | https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/ |
| Vercel | No upper limit on build output files, slower past ~100k; 45 min build; Hobby 100 MB / Pro 1 GB static upload via CLI; 15,000 source-file CLI limit (use `--archive=tgz`); Hobby 100 deployments/day (V) | Git-based build fits; CLI upload of `dist` does not on Hobby. Hobby commercial-use terms not checked (U) | https://vercel.com/docs/limits |

## Recommendation (owner decision)

Cloudflare Workers static assets on the Workers Paid plan, deployed from GitHub Actions at `/` on the default `*.workers.dev` hostname.

| For | Against |
|---|---|
| 100,000 file cap vs ~28k needed; static requests free and unlimited, so the cost is the flat $5/mo | $5/mo (free tier caps at 20k files) |
| No 1 GB site cap, no gh-pages history growth | Range requests unsupported on assets; fine for HTML, relevant only if media ever goes through it (media plan uses R2, see m3-media-hosting.md) |
| Same vendor as the planned R2 media bucket | Vendor lock is low (static files) but a second account to run |

Alternatives:
- GitHub Pages stays fine until ~1 GB if previews move to `actions/deploy-pages` (m3-scale #1-2). $0, no new account. Cost: one copy only, no per-branch previews unless pruned.
- Cloudflare free works only if match pages are grouped to under 20k files (m3-scale fix 7).
- Netlify free is viable but a 15 GB/mo bandwidth hard limit is the risk; its file limits are unverified.
- Vercel Hobby: avoid, 100 MB CLI upload cap and per-day deploy cap.

Until the full import lands, today's 95 files fit every free tier; the $5 is only needed once the site passes 20,000 files.

## Build config

| Env | Default | Meaning |
|---|---|---|
| `SITE_ORIGIN` | `https://thomas-tahk.github.io` | Used for canonical/sitemap URLs |
| `SITE_BASE` | `/broodwar-archive/` | URL path prefix |
| `SITE_NOINDEX` | unset | `1` adds `<meta name="robots" content="noindex">` to every page. Set it for previews. After cutover, build the github.io copy with `SITE_NOINDEX=1` or retire it, so two live copies do not compete in search. |

Check a build: `SITE_ORIGIN=https://x.example SITE_BASE=/ npm run build && node tools/crawl-links.mjs dist https://x.example /`

## Owner cutover steps (Cloudflare)

1. Create a Cloudflare account; subscribe to Workers Paid ($5/mo) when the site nears 20k files.
2. Dashboard: My Profile > API Tokens > create a token with the "Edit Cloudflare Workers" template. Note the Account ID (Workers & Pages overview).
3. GitHub repo > Settings > Secrets and variables > Actions > Variables: add `SITE_ORIGIN`, the origin the site will have, e.g. `https://broodwar-archive.<your-subdomain>.workers.dev` (subdomain: Workers & Pages > Account details).
4. Same page > Secrets: add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
5. Run the "Deploy to Cloudflare" workflow (workflow_dispatch, main). It builds at `/` and runs `wrangler deploy` using `wrangler.jsonc`. If the live URL differs from `SITE_ORIGIN`, fix the variable and re-run.
6. Click through the site, then build the github.io copy with `SITE_NOINDEX=1` or retire `pages.yml` (separate change).

The workflow runs on `main` only and skips with a summary note until the variable and both secrets exist. Custom domain is parked: later, add it under the Worker's Settings > Domains and set `SITE_ORIGIN` to it.

## Not verified

- Wrangler config keys were read from the configuration docs; `wrangler.jsonc` and the `cloudflare/wrangler-action@v4` inputs (`apiToken`, `accountId`, `command`) were not run, since there is no account.
- Netlify file limits; Vercel Hobby commercial terms; Cloudflare Workers account-level request limits for non-asset traffic (none expected).

Share and search basics (all URLs from `SITE_ORIGIN` + `SITE_BASE`): every page gets title, description, canonical, OG and Twitter tags (`src/layouts/Base.astro`, wording in `src/lib/site.js`); `og.png`, favicons regenerate with `node tools/share/gen-assets.mjs`; `robots.txt` is disallow-all with `SITE_NOINDEX=1` (and no sitemap), otherwise allows and points at `sitemap-index.xml`. Crawlers only honour `robots.txt` at the domain root, so it only matters once the site is served at `/`.
