import { isNoindex, absoluteUrl } from '../lib/site.js';

export function GET({ site }) {
  const body = isNoindex()
    ? 'User-agent: *\nDisallow: /\n'
    : `User-agent: *\nAllow: /\n\nSitemap: ${absoluteUrl(site, import.meta.env.BASE_URL, 'sitemap-index.xml')}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
