# Brood War Archive

A public, community catalog of every surviving copy of televised Korean StarCraft: Brood War broadcasts. Each copy is graded for quality, and the gaps (matches with no good copy) are made visible.

**Policy: the archive keeps its own copy of everything it catalogs**, so a game stays watchable even if the original source disappears. Copies are stored privately first, and served from the archive when no official copy is live. File hosting is coming (milestone 4) and is not live yet: today the site links to and embeds copies hosted elsewhere, and maintainers ingest files.

First event: **2001 SKY OSL**.

Site: https://thomas-tahk.github.io/broodwar-archive/

Want to add or fix something? You don't need to code. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Layout

- `catalog/` - the data: YAML for events, series, matches, players, maps and items; schemas in `catalog/schema/`
- `tools/catalog/` - the validator that checks every catalog file
- `tools/submit/` - the issue-form definitions and the bot that turns accepted submissions into pull requests (`npm run submit:templates` regenerates the templates)
- `tools/search/` - builds the search index for the Find page
- `src/`, `astro.config.mjs` - the website, built from the catalog
- `docs/` - catalog format (`docs/catalog-format.md`), design spec, plans
- `.github/` - issue forms and CI workflows (`.github/workflows/`)

## Local dev

```
npm install
npm run validate
npm run dev
```

Other scripts: `npm test`, `npm run build`, `npm run preview`, `npm run bench:scale`. `npm run e2e` builds the real and fixture catalogs, serves `dist/` under `SITE_BASE`, and builds a small synthetic catalog big enough to page, and runs the Playwright specs in `test/e2e/` (run `npm run e2e:install` once for the browser). Screenshots go to a temp folder unless `OUT` is set. See `.claude/skills/verify/SKILL.md`.
