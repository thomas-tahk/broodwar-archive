import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  // Defaults are today's GitHub Pages values; override per host (docs/hosting.md).
  site: process.env.SITE_ORIGIN ?? 'https://thomas-tahk.github.io',
  // Branch previews build under /broodwar-archive/<branch>/ (see pages.yml).
  base: process.env.SITE_BASE ?? '/broodwar-archive/',
  output: 'static',
  trailingSlash: 'always',
  // noindex builds publish no sitemap.
  integrations: process.env.SITE_NOINDEX === '1' ? [] : [sitemap()],
});
